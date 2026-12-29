-- ============================================================================
-- SMART Q P <-> RegisterHIS Real-Time Shared Queue Bridge
-- ============================================================================
-- Safe, additive-only migration on shared Supabase project.
-- - Does NOT drop or alter any RegisterHIS tables or Dashboard views.
-- - Adds tracking columns ONLY on public.sqp_queues.
-- - Auto-syncs RegisterHIS (queue_tickets & demo_queue_tickets) -> sqp_queues
--   and syncs status updates (Call / Complete) back to RegisterHIS without loops.
-- ============================================================================

-- 1. Additive link columns on public.sqp_queues
ALTER TABLE public.sqp_queues
  ADD COLUMN IF NOT EXISTS source_queue_ticket_id uuid,
  ADD COLUMN IF NOT EXISTS source_visit_id uuid,
  ADD COLUMN IF NOT EXISTS source_demo_ticket_id uuid,
  ADD COLUMN IF NOT EXISTS source_app text NOT NULL DEFAULT 'SMART_Q_P';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'sqp_queues_source_queue_ticket_id_key'
  ) THEN
    ALTER TABLE public.sqp_queues
      ADD CONSTRAINT sqp_queues_source_queue_ticket_id_key UNIQUE (source_queue_ticket_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'sqp_queues_source_demo_ticket_id_key'
  ) THEN
    ALTER TABLE public.sqp_queues
      ADD CONSTRAINT sqp_queues_source_demo_ticket_id_key UNIQUE (source_demo_ticket_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_sqp_queues_source_visit_id
  ON public.sqp_queues (source_visit_id)
  WHERE source_visit_id IS NOT NULL;

-- 2. Helper: Map RegisterHIS department_code / service_point -> sqp_stations.station_code
CREATE OR REPLACE FUNCTION public.sqp_map_register_dept_to_station(
  p_dept text,
  p_service_point text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_dept text := upper(coalesce(trim(p_dept), ''));
  v_sp   text := coalesce(trim(p_service_point), '');
BEGIN
  IF v_dept IN ('ER', 'ER_ROOM') OR v_sp ILIKE '%ER%' OR v_sp ILIKE '%ฉุกเฉิน%' THEN
    RETURN 'ER_ROOM';
  ELSIF v_dept IN ('ISOLATION', 'ISOLATION_ROOM') OR v_sp ILIKE '%แยกโรค%' THEN
    RETURN 'ISOLATION_ROOM';
  ELSIF v_dept IN ('EXAM_1', 'EXAM_01') OR v_sp ILIKE '%ห้องตรวจ 1%' OR v_sp ILIKE '%ห้องตรวจที่ 1%' THEN
    RETURN 'EXAM_01';
  ELSIF v_dept IN ('EXAM_2', 'EXAM_02') OR v_sp ILIKE '%ห้องตรวจ 2%' OR v_sp ILIKE '%ห้องตรวจที่ 2%' THEN
    RETURN 'EXAM_02';
  ELSIF v_dept IN ('PROCEDURE', 'PROC', 'TREATMENT_ROOM') OR v_sp ILIKE '%หัตถการ%' THEN
    RETURN 'TREATMENT_ROOM';
  ELSIF v_dept IN ('POST_EXAM') OR v_sp ILIKE '%หลังพบแพทย์%' THEN
    RETURN 'POST_EXAM';
  ELSIF v_dept IN ('PHARMACY', 'PHARM') OR v_sp ILIKE '%ห้องยา%' THEN
    RETURN 'PHARMACY';
  ELSIF v_dept IN ('FINANCE', 'FIN', 'CASHIER') OR v_sp ILIKE '%การเงิน%' OR v_sp ILIKE '%ชำระเงิน%' THEN
    RETURN 'FINANCE';
  ELSIF v_dept IN ('EXAM') THEN
    RETURN 'EXAM_01';
  ELSE
    RETURN 'ROUTING_01';
  END IF;
END;
$$;

-- 3. Helper: Normalize RegisterHIS queue number & clinic_prefix for SMART Q P
CREATE OR REPLACE FUNCTION public.sqp_normalize_register_queue(
  p_dept text,
  p_raw_queue_number text,
  p_raw_prefix text DEFAULT NULL
)
RETURNS TABLE(clinic_prefix text, queue_number text)
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_dept   text := upper(coalesce(trim(p_dept), ''));
  v_prefix text := upper(coalesce(trim(p_raw_prefix), ''));
  v_digits text := regexp_replace(coalesce(p_raw_queue_number, ''), '[^0-9]', '', 'g');
BEGIN
  IF v_digits = '' THEN
    v_digits := '001';
  ELSIF length(v_digits) < 3 THEN
    v_digits := lpad(v_digits, 3, '0');
  END IF;

  IF v_dept IN ('ER', 'ER_ROOM') OR v_prefix = 'E' THEN
    RETURN QUERY SELECT 'E'::text, ('E' || v_digits)::text;
  ELSIF v_dept IN ('ISOLATION', 'ISOLATION_ROOM') OR v_prefix IN ('A', 'I') THEN
    RETURN QUERY SELECT 'A'::text, ('A' || v_digits)::text;
  ELSIF v_dept IN ('PROCEDURE', 'PROC', 'TREATMENT_ROOM') OR v_prefix IN ('T', 'P') THEN
    RETURN QUERY SELECT 'T'::text, ('T' || v_digits)::text;
  ELSIF v_dept IN ('NCD') OR v_prefix = 'N' THEN
    RETURN QUERY SELECT 'N'::text, ('N' || v_digits)::text;
  ELSE
    RETURN QUERY SELECT 'OPD'::text, v_digits::text;
  END IF;
END;
$$;

-- 4. Trigger Function: RegisterHIS public.queue_tickets -> public.sqp_queues
CREATE OR REPLACE FUNCTION public.sqp_sync_from_register_queue_ticket()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_station text;
  v_prefix  text;
  v_qnum    text;
  v_triage  text;
  v_status  text;
BEGIN
  -- Prevent infinite trigger loop with bidirectional sync
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  v_station := public.sqp_map_register_dept_to_station(NEW.department_code, NEW.counter_label);

  SELECT n.clinic_prefix, n.queue_number
    INTO v_prefix, v_qnum
  FROM public.sqp_normalize_register_queue(NEW.department_code, NEW.queue_number, NEW.queue_prefix) AS n;

  -- Map RegisterHIS red flag / priority_level -> 4-level สพฉ. Triage
  IF coalesce(NEW.is_red_flag, false) OR NEW.priority_level <= 1 OR upper(coalesce(NEW.department_code, '')) = 'ER' THEN
    v_triage := 'RED';
  ELSIF NEW.priority_level = 2 THEN
    v_triage := 'YELLOW';
  ELSIF NEW.priority_level = 3 THEN
    v_triage := 'GREEN';
  ELSE
    v_triage := 'WHITE';
  END IF;

  -- Map queue_status_enum -> sqp_queues.status
  v_status := CASE NEW.status::text
    WHEN 'waiting'     THEN 'waiting'
    WHEN 'calling'     THEN 'calling'
    WHEN 'serving'     THEN 'serving'
    WHEN 'completed'   THEN 'completed'
    WHEN 'transferred' THEN 'waiting'
    ELSE 'skipped'
  END;

  INSERT INTO public.sqp_queues (
    service_date,
    queue_number,
    clinic_prefix,
    triage_level,
    status,
    current_station_code,
    assigned_room_code,
    created_at,
    called_at,
    completed_at,
    source_queue_ticket_id,
    source_visit_id,
    source_app
  )
  VALUES (
    coalesce(NEW.queue_date, (now() AT TIME ZONE 'Asia/Bangkok')::date),
    v_qnum,
    v_prefix,
    v_triage,
    v_status,
    v_station,
    v_station,
    coalesce(NEW.created_at, now()),
    NEW.called_at,
    NEW.completed_at,
    NEW.id,
    NEW.visit_id,
    'REGISTER_HIS'
  )
  ON CONFLICT (source_queue_ticket_id) DO UPDATE SET
    triage_level         = EXCLUDED.triage_level,
    status               = EXCLUDED.status,
    current_station_code = EXCLUDED.current_station_code,
    assigned_room_code   = EXCLUDED.assigned_room_code,
    called_at            = coalesce(EXCLUDED.called_at, public.sqp_queues.called_at),
    completed_at         = coalesce(EXCLUDED.completed_at, public.sqp_queues.completed_at);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sqp_sync_from_queue_tickets ON public.queue_tickets;
CREATE TRIGGER trg_sqp_sync_from_queue_tickets
  AFTER INSERT OR UPDATE ON public.queue_tickets
  FOR EACH ROW
  EXECUTE FUNCTION public.sqp_sync_from_register_queue_ticket();

-- 5. Trigger Function: RegisterHIS Demo public.demo_queue_tickets -> public.sqp_queues
CREATE OR REPLACE FUNCTION public.sqp_sync_from_demo_queue_ticket()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_station  text;
  v_prefix   text;
  v_qnum     text;
  v_triage   text;
  v_status   text;
  v_qdate    date;
  v_existing uuid;
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  v_qdate   := coalesce(NEW.queue_date, (now() AT TIME ZONE 'Asia/Bangkok')::date);
  v_station := public.sqp_map_register_dept_to_station(NEW.dept_code, NEW.service_point);

  SELECT n.clinic_prefix, n.queue_number
    INTO v_prefix, v_qnum
  FROM public.sqp_normalize_register_queue(NEW.dept_code, NEW.ticket_no, left(NEW.ticket_no, 1)) AS n;

  -- If RegisterHIS already synced this exact ticket via queue_tickets in the last 15s,
  -- attach source_demo_ticket_id to that existing row instead of creating a duplicate.
  SELECT id INTO v_existing
  FROM public.sqp_queues
  WHERE source_app = 'REGISTER_HIS'
    AND service_date = v_qdate
    AND queue_number = v_qnum
    AND source_demo_ticket_id IS NULL
    AND created_at >= coalesce(NEW.created_at, now()) - interval '15 seconds'
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_existing IS NOT NULL THEN
    UPDATE public.sqp_queues
    SET source_demo_ticket_id = NEW.id
    WHERE id = v_existing;
    RETURN NEW;
  END IF;

  IF coalesce(NEW.is_emergency, false) OR v_station = 'ER_ROOM' THEN
    v_triage := 'RED';
  ELSE
    v_triage := 'GREEN';
  END IF;

  v_status := CASE lower(coalesce(NEW.status, 'waiting'))
    WHEN 'waiting'   THEN 'waiting'
    WHEN 'calling'   THEN 'calling'
    WHEN 'serving'   THEN 'serving'
    WHEN 'completed' THEN 'completed'
    ELSE 'skipped'
  END;

  INSERT INTO public.sqp_queues (
    service_date,
    queue_number,
    clinic_prefix,
    triage_level,
    status,
    current_station_code,
    assigned_room_code,
    created_at,
    called_at,
    source_demo_ticket_id,
    source_app
  )
  VALUES (
    v_qdate,
    v_qnum,
    v_prefix,
    v_triage,
    v_status,
    v_station,
    v_station,
    coalesce(NEW.created_at, now()),
    NEW.called_at,
    NEW.id,
    'REGISTER_HIS_DEMO'
  )
  ON CONFLICT (source_demo_ticket_id) DO UPDATE SET
    triage_level         = EXCLUDED.triage_level,
    status               = EXCLUDED.status,
    current_station_code = EXCLUDED.current_station_code,
    assigned_room_code   = EXCLUDED.assigned_room_code,
    called_at            = coalesce(EXCLUDED.called_at, public.sqp_queues.called_at);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sqp_sync_from_demo_queue_tickets ON public.demo_queue_tickets;
CREATE TRIGGER trg_sqp_sync_from_demo_queue_tickets
  AFTER INSERT OR UPDATE ON public.demo_queue_tickets
  FOR EACH ROW
  EXECUTE FUNCTION public.sqp_sync_from_demo_queue_ticket();

-- 6. Bidirectional Sync: SMART Q P (sqp_queues) -> RegisterHIS (queue_tickets / demo_queue_tickets)
CREATE OR REPLACE FUNCTION public.sqp_sync_back_to_register()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  IF NEW.source_queue_ticket_id IS NOT NULL THEN
    UPDATE public.queue_tickets
    SET
      status       = NEW.status::queue_status_enum,
      called_at    = coalesce(NEW.called_at, called_at),
      completed_at = coalesce(NEW.completed_at, completed_at),
      updated_at   = now()
    WHERE id = NEW.source_queue_ticket_id;
  END IF;

  IF NEW.source_demo_ticket_id IS NOT NULL THEN
    UPDATE public.demo_queue_tickets
    SET
      status    = CASE NEW.status WHEN 'serving' THEN 'calling' ELSE NEW.status END,
      called_at = coalesce(NEW.called_at, called_at)
    WHERE id = NEW.source_demo_ticket_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sqp_sync_back_to_register ON public.sqp_queues;
CREATE TRIGGER trg_sqp_sync_back_to_register
  AFTER UPDATE OF status, called_at, completed_at ON public.sqp_queues
  FOR EACH ROW
  EXECUTE FUNCTION public.sqp_sync_back_to_register();
