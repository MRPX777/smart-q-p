-- ============================================================================
-- SMART Q P — Additive Idempotent Demo Schema Patch (supabase/demo_patch_smartqp.sql)
-- Safe to run on shared Supabase Cloud Demo project alongside sibling apps.
-- Does NOT alter or drop any existing tables.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.sqp_stations (
  id TEXT PRIMARY KEY,
  station_code TEXT UNIQUE NOT NULL,
  tv_zone TEXT,
  name_th TEXT NOT NULL,
  name_en TEXT NOT NULL,
  department_th TEXT NOT NULL,
  department_en TEXT NOT NULL,
  is_staff_eligible BOOLEAN NOT NULL DEFAULT true,
  is_transfer_eligible BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.sqp_queues (
  id TEXT PRIMARY KEY,
  queue_number TEXT NOT NULL,
  clinic_prefix TEXT NOT NULL DEFAULT '',
  triage_level TEXT NOT NULL CHECK (triage_level IN ('RED', 'YELLOW', 'GREEN', 'WHITE')),
  status TEXT NOT NULL CHECK (status IN ('WAITING', 'SERVING', 'COMPLETED', 'SKIPPED', 'CANCELLED')),
  current_station_code TEXT NOT NULL,
  assigned_room_code TEXT NOT NULL,
  patient_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  called_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  wait_time_sec INTEGER,
  service_time_sec INTEGER,
  called_by_staff TEXT
);

CREATE TABLE IF NOT EXISTS public.sqp_queue_logs (
  id TEXT PRIMARY KEY,
  queue_id TEXT NOT NULL,
  queue_number TEXT NOT NULL,
  triage_level TEXT NOT NULL,
  action TEXT NOT NULL,
  station_code TEXT NOT NULL,
  target_station_code TEXT,
  skipped_over_queue TEXT,
  staff_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sqp_code_call_logs (
  id TEXT PRIMARY KEY,
  code_type TEXT NOT NULL DEFAULT 'CODE BLUE',
  code_title_th TEXT NOT NULL DEFAULT 'ผู้ป่วยหัวใจหยุดเต้น',
  code_title_en TEXT NOT NULL DEFAULT 'CPR / Cardiac Arrest',
  badge_color TEXT NOT NULL DEFAULT '#1D4ED8',
  station_code TEXT NOT NULL,
  station_name_th TEXT NOT NULL,
  triggered_by TEXT NOT NULL,
  staff_name TEXT,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  is_active BOOLEAN NOT NULL DEFAULT true,
  triggered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ,
  resolved_by TEXT
);

CREATE TABLE IF NOT EXISTS public.sqp_staff_roles (
  id TEXT PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  email TEXT,
  username TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  role_title TEXT,
  default_station_code TEXT NOT NULL DEFAULT 'TRIAGE_GATE',
  face_descriptor JSONB,
  face_enabled BOOLEAN NOT NULL DEFAULT false
);

-- Enable Row Level Security (Demo-safe policies)
ALTER TABLE public.sqp_stations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sqp_queues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sqp_queue_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sqp_code_call_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sqp_staff_roles ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'sqp_stations' AND policyname = 'sqp_stations_demo_all') THEN
    CREATE POLICY sqp_stations_demo_all ON public.sqp_stations FOR ALL USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'sqp_queues' AND policyname = 'sqp_queues_demo_all') THEN
    CREATE POLICY sqp_queues_demo_all ON public.sqp_queues FOR ALL USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'sqp_queue_logs' AND policyname = 'sqp_queue_logs_demo_all') THEN
    CREATE POLICY sqp_queue_logs_demo_all ON public.sqp_queue_logs FOR ALL USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'sqp_code_call_logs' AND policyname = 'sqp_code_call_logs_demo_all') THEN
    CREATE POLICY sqp_code_call_logs_demo_all ON public.sqp_code_call_logs FOR ALL USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'sqp_staff_roles' AND policyname = 'sqp_staff_roles_demo_all') THEN
    CREATE POLICY sqp_staff_roles_demo_all ON public.sqp_staff_roles FOR ALL USING (true) WITH CHECK (true);
  END IF;
END $$;

-- Seed 9 canonical stations (idempotent)
INSERT INTO public.sqp_stations (id, station_code, tv_zone, name_th, name_en, department_th, department_en, is_staff_eligible, is_transfer_eligible, sort_order)
VALUES
  ('st-triage-gate', 'TRIAGE_GATE', NULL, 'จุดคัดกรอง / แยกห้องตรวจ', 'TRIAGE GATE', 'แผนกผู้ป่วยนอก', 'GENERAL OPD', true, false, 0),
  ('st-er-room', 'ER_ROOM', 'TV_ZONE_1_ER', 'ห้อง ER', 'ER ROOM', 'จุด ER และห้องแยกโรค', 'EMERGENCY & ISOLATION', true, true, 1),
  ('st-isolation-room', 'ISOLATION_ROOM', 'TV_ZONE_1_ER', 'ห้องแยกโรค', 'ISOLATION ROOM', 'จุด ER และห้องแยกโรค', 'EMERGENCY & ISOLATION', true, true, 2),
  ('st-exam-01', 'EXAM_01', 'TV_ZONE_2_OPD', 'ห้องตรวจที่ 1', 'EXAM ROOM 1', 'แผนกผู้ป่วยนอก', 'OPD EXAM ZONE', true, true, 3),
  ('st-exam-02', 'EXAM_02', 'TV_ZONE_2_OPD', 'ห้องตรวจที่ 2', 'EXAM ROOM 2', 'แผนกผู้ป่วยนอก', 'OPD EXAM ZONE', true, true, 4),
  ('st-treatment-room', 'TREATMENT_ROOM', 'TV_ZONE_2_OPD', 'ห้องหัตถการ', 'TREATMENT ROOM', 'แผนกผู้ป่วยนอก', 'OPD EXAM ZONE', true, true, 5),
  ('st-post-exam', 'POST_EXAM', 'TV_ZONE_2_OPD', 'จุดหลังพบแพทย์', 'POST-EXAM DESK', 'แผนกผู้ป่วยนอก', 'OPD EXAM ZONE', true, true, 6),
  ('st-pharmacy', 'PHARMACY', 'TV_ZONE_3_PHARM_FIN', 'ห้องยา', 'PHARMACY', 'ห้องยาและการเงิน', 'PHARMACY & FINANCE', true, true, 7),
  ('st-finance', 'FINANCE', 'TV_ZONE_3_PHARM_FIN', 'ห้องการเงิน', 'FINANCE', 'ห้องยาและการเงิน', 'PHARMACY & FINANCE', true, true, 8)
ON CONFLICT (station_code) DO NOTHING;

-- Seed strictly synthetic demo queues (idempotent)
INSERT INTO public.sqp_queues (id, queue_number, clinic_prefix, triage_level, status, current_station_code, assigned_room_code)
VALUES
  ('demo-q-e001', 'E001', 'E', 'RED', 'SERVING', 'ER_ROOM', 'ER_ROOM'),
  ('demo-q-e002', 'E002', 'E', 'RED', 'WAITING', 'ER_ROOM', 'ER_ROOM'),
  ('demo-q-042', '042', '', 'GREEN', 'SERVING', 'EXAM_02', 'EXAM_02'),
  ('demo-q-n085', 'N085', 'N', 'YELLOW', 'WAITING', 'EXAM_01', 'EXAM_01'),
  ('demo-q-043', '043', '', 'GREEN', 'WAITING', 'EXAM_01', 'EXAM_01'),
  ('demo-q-039', '039', '', 'GREEN', 'SERVING', 'PHARMACY', 'PHARMACY')
ON CONFLICT (id) DO NOTHING;
