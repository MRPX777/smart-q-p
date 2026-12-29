import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { EmergencyCodeDefinition } from '../lib/emergencyCodes';
import { stopAllCodeCallAudioAndTimers } from '../lib/speech';
import { DEFAULT_STATIONS, getStationNameTh, getTvZoneForStation, STATION_MAP } from '../lib/stations';
import { isSupabaseConfigured, supabase } from '../lib/supabaseClient';
import { sortQueuesByTriagePriority } from '../lib/triage';
import type {
  BroadcastEvent,
  ClinicPrefix,
  LiveTriageSummary,
  SqpCodeCallLog,
  SqpQueue,
  SqpQueueLog,
  SqpStation,
  StationCode,
  TriageLevel,
  TvZoneCode,
} from '../types/sqp';

const STORAGE_QUEUES_KEY = 'sqp_demo_queues_v2';
const STORAGE_LOGS_KEY = 'sqp_demo_logs_v2';
const STORAGE_CODE_CALL_KEY = 'sqp_demo_code_calls_v2';
const CHANNEL_NAME = 'smart-q-p-lan-sync';
const EMERGENCY_BC_NAME = 'smart_qp_emergency';
const EMERGENCY_RT_CHANNEL = 'smart-qp-emergency-live';

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function getBangkokDateStr(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
}

function toDbStatus(status: SqpQueue['status']): string {
  return status.toLowerCase();
}

function fromDbStatus(raw: unknown): SqpQueue['status'] {
  const up = String(raw ?? 'WAITING').toUpperCase();
  if (up === 'CALLING' || up === 'SERVING') return 'SERVING';
  if (up === 'COMPLETED') return 'COMPLETED';
  if (up === 'SKIPPED') return 'SKIPPED';
  return 'WAITING';
}

function toDbPrefix(prefix: ClinicPrefix): string {
  return prefix === '' ? 'OPD' : prefix;
}

function fromDbPrefix(raw: unknown): ClinicPrefix {
  const s = String(raw ?? '').toUpperCase();
  if (s === 'OPD' || s === '') return '';
  if (s === 'N' || s === 'T' || s === 'A' || s === 'E') return s;
  return '';
}

function normalizeQueueRow(row: Record<string, unknown>): SqpQueue {
  return {
    id: String(row.id ?? generateUuid()),
    queue_number: String(row.queue_number ?? ''),
    clinic_prefix: fromDbPrefix(row.clinic_prefix),
    triage_level: (String(row.triage_level ?? 'WHITE').toUpperCase() as TriageLevel),
    status: fromDbStatus(row.status),
    current_station_code: String(row.current_station_code ?? row.assigned_room_code ?? 'EXAM_01') as StationCode,
    assigned_room_code: String(row.assigned_room_code ?? row.current_station_code ?? 'EXAM_01') as StationCode,
    created_at: String(row.created_at ?? new Date().toISOString()),
    called_at: (row.called_at as string | null) ?? null,
    completed_at: (row.completed_at as string | null) ?? null,
    wait_time_sec: typeof row.wait_time_sec === 'number' ? row.wait_time_sec : null,
    service_time_sec: typeof row.service_time_sec === 'number' ? row.service_time_sec : null,
    called_by_staff: (row.called_by_staff as string | null) ?? null,
  };
}

function normalizeLogRow(row: Record<string, unknown>, queueMap: Map<string, SqpQueue>): SqpQueueLog {
  const qId = String(row.queue_id ?? '');
  const linked = queueMap.get(qId);
  const rawAction = String(row.action_type ?? row.action ?? 'CALL').toUpperCase();
  const action = (rawAction === 'CHANGE_TRIAGE' ? 'TRIAGE_UPDATE' : rawAction) as SqpQueueLog['action'];
  return {
    id: String(row.id ?? generateUuid()),
    queue_id: qId,
    queue_number: String(row.queue_number ?? linked?.queue_number ?? '-'),
    triage_level: (String(row.triage_level_snapshot ?? row.triage_level ?? linked?.triage_level ?? 'WHITE').toUpperCase() as TriageLevel),
    action,
    station_code: String(row.from_station_code ?? row.station_code ?? 'EXAM_01') as StationCode,
    target_station_code: (row.to_station_code ?? row.target_station_code ?? null) as StationCode | null,
    skipped_over_queue: (row.skipped_over_queue as string | null) ?? null,
    staff_name: String(row.performed_by ?? row.staff_name ?? 'เจ้าหน้าที่'),
    created_at: String(row.created_at ?? new Date().toISOString()),
  };
}

function createInitialDemoQueues(): SqpQueue[] {
  const now = Date.now();
  return [
    // TV ZONE 1: ER & Isolation
    {
      id: 'q-e001',
      queue_number: 'E001',
      clinic_prefix: 'E',
      triage_level: 'RED',
      status: 'SERVING',
      current_station_code: 'ER_ROOM',
      assigned_room_code: 'ER_ROOM',
      created_at: new Date(now - 5 * 60000).toISOString(),
      called_at: new Date(now - 1 * 60000).toISOString(),
      called_by_staff: 'พยาบาล ER',
    },
    {
      id: 'q-e002',
      queue_number: 'E002',
      clinic_prefix: 'E',
      triage_level: 'RED',
      status: 'WAITING',
      current_station_code: 'ER_ROOM',
      assigned_room_code: 'ER_ROOM',
      created_at: new Date(now - 1.5 * 60000).toISOString(),
    },
    {
      id: 'q-a027',
      queue_number: 'A027',
      clinic_prefix: 'A',
      triage_level: 'YELLOW',
      status: 'WAITING',
      current_station_code: 'ISOLATION_ROOM',
      assigned_room_code: 'ISOLATION_ROOM',
      created_at: new Date(now - 11 * 60000).toISOString(),
    },

    // TV ZONE 2: OPD Exam Zone (Exam 1, Exam 2, Treatment, Post-Exam)
    {
      id: 'q-042',
      queue_number: '042',
      clinic_prefix: '',
      triage_level: 'GREEN',
      status: 'SERVING',
      current_station_code: 'EXAM_02',
      assigned_room_code: 'EXAM_02',
      created_at: new Date(now - 18 * 60000).toISOString(),
      called_at: new Date(now - 2 * 60000).toISOString(),
      called_by_staff: 'เจ้าหน้าที่คัดกรอง',
    },
    {
      id: 'q-n085',
      queue_number: 'N085',
      clinic_prefix: 'N',
      triage_level: 'YELLOW',
      status: 'WAITING',
      current_station_code: 'EXAM_01',
      assigned_room_code: 'EXAM_01',
      created_at: new Date(now - 16.5 * 60000).toISOString(), // >15 min overdue warning
    },
    {
      id: 'q-043',
      queue_number: '043',
      clinic_prefix: '',
      triage_level: 'GREEN',
      status: 'WAITING',
      current_station_code: 'EXAM_01',
      assigned_room_code: 'EXAM_01',
      created_at: new Date(now - 8.2 * 60000).toISOString(),
    },
    {
      id: 'q-t012',
      queue_number: 'T012',
      clinic_prefix: 'T',
      triage_level: 'WHITE',
      status: 'WAITING',
      current_station_code: 'TREATMENT_ROOM',
      assigned_room_code: 'TREATMENT_ROOM',
      created_at: new Date(now - 5.5 * 60000).toISOString(),
    },
    {
      id: 'q-044',
      queue_number: '044',
      clinic_prefix: '',
      triage_level: 'GREEN',
      status: 'WAITING',
      current_station_code: 'POST_EXAM',
      assigned_room_code: 'POST_EXAM',
      created_at: new Date(now - 6.5 * 60000).toISOString(),
    },

    // TV ZONE 3: Pharmacy & Finance
    {
      id: 'q-039',
      queue_number: '039',
      clinic_prefix: '',
      triage_level: 'GREEN',
      status: 'SERVING',
      current_station_code: 'PHARMACY',
      assigned_room_code: 'PHARMACY',
      created_at: new Date(now - 28 * 60000).toISOString(),
      called_at: new Date(now - 3 * 60000).toISOString(),
      called_by_staff: 'เภสัชกร',
    },
    {
      id: 'q-040',
      queue_number: '040',
      clinic_prefix: '',
      triage_level: 'WHITE',
      status: 'WAITING',
      current_station_code: 'FINANCE',
      assigned_room_code: 'FINANCE',
      created_at: new Date(now - 7 * 60000).toISOString(),
    },
    {
      id: 'q-041',
      queue_number: '041',
      clinic_prefix: '',
      triage_level: 'GREEN',
      status: 'WAITING',
      current_station_code: 'PHARMACY',
      assigned_room_code: 'PHARMACY',
      created_at: new Date(now - 4 * 60000).toISOString(),
    },

    // Recently Completed / Called history
    {
      id: 'q-038',
      queue_number: '038',
      clinic_prefix: '',
      triage_level: 'WHITE',
      status: 'COMPLETED',
      current_station_code: 'EXAM_01',
      assigned_room_code: 'EXAM_01',
      created_at: new Date(now - 45 * 60000).toISOString(),
      called_at: new Date(now - 22 * 60000).toISOString(),
      completed_at: new Date(now - 14 * 60000).toISOString(),
      called_by_staff: 'เจ้าหน้าที่ห้องตรวจ 1',
    },
    {
      id: 'q-a025',
      queue_number: 'A025',
      clinic_prefix: 'A',
      triage_level: 'YELLOW',
      status: 'COMPLETED',
      current_station_code: 'ISOLATION_ROOM',
      assigned_room_code: 'ISOLATION_ROOM',
      created_at: new Date(now - 40 * 60000).toISOString(),
      called_at: new Date(now - 20 * 60000).toISOString(),
      completed_at: new Date(now - 10 * 60000).toISOString(),
      called_by_staff: 'พยาบาล ER',
    },
    {
      id: 'q-037',
      queue_number: '037',
      clinic_prefix: '',
      triage_level: 'WHITE',
      status: 'COMPLETED',
      current_station_code: 'FINANCE',
      assigned_room_code: 'FINANCE',
      created_at: new Date(now - 50 * 60000).toISOString(),
      called_at: new Date(now - 30 * 60000).toISOString(),
      completed_at: new Date(now - 25 * 60000).toISOString(),
      called_by_staff: 'เจ้าหน้าที่การเงิน',
    },
  ];
}

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(key: string, value: T) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export function useSqpStore(onBroadcast?: (event: BroadcastEvent) => void) {
  const [stations, setStations] = useState<SqpStation[]>(DEFAULT_STATIONS);
  const [queues, setQueues] = useState<SqpQueue[]>(() => {
    if (isSupabaseConfigured) return [];
    const existing = readLocal<SqpQueue[] | null>(STORAGE_QUEUES_KEY, null);
    if (existing && existing.length > 0) return existing;
    const seeded = createInitialDemoQueues();
    writeLocal(STORAGE_QUEUES_KEY, seeded);
    return seeded;
  });
  const [logs, setLogs] = useState<SqpQueueLog[]>(() =>
    isSupabaseConfigured ? [] : readLocal<SqpQueueLog[]>(STORAGE_LOGS_KEY, [])
  );
  const [codeCalls, setCodeCalls] = useState<SqpCodeCallLog[]>(() =>
    isSupabaseConfigured ? [] : readLocal<SqpCodeCallLog[]>(STORAGE_CODE_CALL_KEY, [])
  );
  const [activeCodeCall, setActiveCodeCall] = useState<SqpCodeCallLog | null>(() => {
    if (isSupabaseConfigured) return null;
    const initial = readLocal<SqpCodeCallLog[]>(STORAGE_CODE_CALL_KEY, []);
    return initial.find((c) => c.is_active && c.status !== 'ENDED') ?? null;
  });
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);

  const onBroadcastRef = useRef(onBroadcast);
  onBroadcastRef.current = onBroadcast;

  const bcRef = useRef<BroadcastChannel | null>(null);
  const emergencyBcRef = useRef<BroadcastChannel | null>(null);
  const supabaseChannelRef = useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null);
  const emergencyChannelRef = useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null);
  const isFetchingRef = useRef<boolean>(false);

  const emitBroadcast = useCallback((event: BroadcastEvent) => {
    if (bcRef.current) {
      bcRef.current.postMessage(event);
    }
    if (supabaseChannelRef.current) {
      supabaseChannelRef.current.send({
        type: 'broadcast',
        event: 'sqp_event',
        payload: event,
      });
    }
  }, []);

  const fetchFromSupabase = useCallback(async () => {
    if (!supabase || isFetchingRef.current) return;
    isFetchingRef.current = true;
    try {
      const [stRes, qRes, lRes, cRes] = await Promise.all([
        supabase.from('sqp_stations').select('*').order('sort_order', { ascending: true }),
        supabase.from('sqp_queues').select('*').order('created_at', { ascending: true }),
        supabase.from('sqp_queue_logs').select('*').order('created_at', { ascending: false }).limit(250),
        supabase.from('sqp_code_call_logs').select('*').order('triggered_at', { ascending: false }).limit(50),
      ]);

      if (stRes.data && stRes.data.length > 0) {
        const normalizedStations: SqpStation[] = (stRes.data as Record<string, unknown>[])
          .filter((row) => row.is_active !== false)
          .map((row, idx) => {
            const code = String(row.station_code ?? '') as StationCode;
            const fallback = STATION_MAP[code];
            const nameTh = String(row.name_th || row.station_name_th || fallback?.name_th || code);
            const nameEn = String(row.name_en || row.station_name_en || fallback?.name_en || code);
            const deptTh = String(
              row.department_th || row.department_name_th || fallback?.department_th || 'แผนกผู้ป่วยนอก'
            );
            const deptEn = String(
              row.department_en || row.department_name_en || fallback?.department_en || 'GENERAL OPD'
            );
            return {
              id: String(row.id ?? fallback?.id ?? `st-${idx}`),
              station_code: code,
              tv_zone: (row.tv_zone as TvZoneCode | null) ?? fallback?.tv_zone ?? null,
              name_th: nameTh,
              name_en: nameEn,
              department_th: deptTh,
              department_en: deptEn,
              is_staff_eligible: row.is_staff_eligible !== false,
              is_transfer_eligible: row.is_transfer_eligible !== false,
              sort_order: typeof row.sort_order === 'number' ? row.sort_order : fallback?.sort_order ?? idx,
            };
          });
        if (normalizedStations.length > 0) {
          setStations(normalizedStations);
        }
      }
      let normalizedQueues: SqpQueue[] = [];
      if (qRes.data) {
        normalizedQueues = (qRes.data as Record<string, unknown>[]).map(normalizeQueueRow);
        setQueues(normalizedQueues);
      }
      if (lRes.data) {
        const qMap = new Map(normalizedQueues.map((q) => [q.id, q]));
        setLogs((lRes.data as Record<string, unknown>[]).map((r) => normalizeLogRow(r, qMap)));
      }
      if (cRes.data) {
        const fetched = cRes.data as SqpCodeCallLog[];
        setCodeCalls(fetched);
        setActiveCodeCall(fetched.find((c) => c.is_active && c.status !== 'ENDED') ?? null);
      }
      setIsOnline(true);
    } catch {
      setIsOnline(false);
    } finally {
      isFetchingRef.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const applyTriggeredEmergency = (record: SqpCodeCallLog) => {
      setActiveCodeCall(record);
      setCodeCalls((prev) => {
        const next = [record, ...prev.filter((c) => c.id !== record.id)];
        if (!isSupabaseConfigured) {
          writeLocal(STORAGE_CODE_CALL_KEY, next);
        }
        return next;
      });
      onBroadcastRef.current?.({
        type: 'CODE_CALL',
        stationCode: record.station_code,
        staffName: record.triggered_by || record.staff_name,
        codeCall: record,
        timestamp: Date.now(),
      });
    };

    const applyEndedEmergency = (payload?: {
      id?: string;
      resolvedBy?: string;
      resolvedAt?: string;
    }) => {
      stopAllCodeCallAudioAndTimers();
      setActiveCodeCall(null);
      const resolvedAt = payload?.resolvedAt ?? new Date().toISOString();
      setCodeCalls((prev) => {
        const next = prev.map((c) =>
          !payload?.id || c.id === payload.id
            ? {
                ...c,
                is_active: false,
                status: 'ENDED' as const,
                resolved_at: resolvedAt,
                resolved_by: payload?.resolvedBy ?? c.resolved_by ?? null,
              }
            : c
        );
        if (!isSupabaseConfigured) {
          writeLocal(STORAGE_CODE_CALL_KEY, next);
        }
        return next;
      });
      onBroadcastRef.current?.({
        type: 'CODE_CALL_RESOLVE',
        stationCode: 'TRIAGE_GATE',
        timestamp: Date.now(),
      });
    };

    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(CHANNEL_NAME);
      bcRef.current = bc;
      bc.onmessage = (msg) => {
        const evt = msg.data as BroadcastEvent;
        if (!isSupabaseConfigured) {
          setQueues(readLocal<SqpQueue[]>(STORAGE_QUEUES_KEY, []));
          setLogs(readLocal<SqpQueueLog[]>(STORAGE_LOGS_KEY, []));
          const storedCalls = readLocal<SqpCodeCallLog[]>(STORAGE_CODE_CALL_KEY, []);
          setCodeCalls(storedCalls);
          setActiveCodeCall(storedCalls.find((c) => c.is_active && c.status !== 'ENDED') ?? null);
        }
        if (evt && evt.type !== 'QUEUE_SYNC') {
          onBroadcastRef.current?.(evt);
        }
      };

      const eBc = new BroadcastChannel(EMERGENCY_BC_NAME);
      emergencyBcRef.current = eBc;
      eBc.onmessage = (msg) => {
        const data = msg.data as
          | { type: 'TRIGGER'; payload: SqpCodeCallLog }
          | { type: 'END'; payload?: { id?: string; resolvedBy?: string; resolvedAt?: string } };
        if (data?.type === 'TRIGGER' && data.payload) {
          applyTriggeredEmergency(data.payload);
        } else if (data?.type === 'END') {
          applyEndedEmergency(data.payload);
        }
      };
    }

    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      return () => {
        bcRef.current?.close();
        emergencyBcRef.current?.close();
      };
    }

    fetchFromSupabase();

    const channel = supabase
      .channel('sqp_realtime_channel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sqp_queues' }, () => {
        fetchFromSupabase();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'sqp_code_call_logs' }, ({ new: newRow }) => {
        const rec = newRow as SqpCodeCallLog;
        if (rec && rec.is_active && rec.status !== 'ENDED') {
          applyTriggeredEmergency(rec);
        }
        fetchFromSupabase();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'sqp_code_call_logs' }, ({ new: updatedRow }) => {
        const rec = updatedRow as SqpCodeCallLog;
        if (rec && (!rec.is_active || rec.status === 'ENDED')) {
          applyEndedEmergency({
            id: rec.id,
            resolvedBy: rec.resolved_by ?? undefined,
            resolvedAt: rec.resolved_at ?? undefined,
          });
        }
        fetchFromSupabase();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'sqp_queue_logs' }, () => {
        fetchFromSupabase();
      })
      .on('broadcast', { event: 'sqp_event' }, ({ payload }) => {
        const evt = payload as BroadcastEvent;
        if (evt?.type === 'QUEUE_SYNC' || evt?.type === 'CALL') {
          fetchFromSupabase();
        }
        onBroadcastRef.current?.(evt);
      })
      .subscribe((status) => {
        setIsOnline(status === 'SUBSCRIBED');
      });

    supabaseChannelRef.current = channel;

    const emergencyChannel = supabase
      .channel(EMERGENCY_RT_CHANNEL, { config: { broadcast: { self: true } } })
      .on('broadcast', { event: 'CODE_CALL_TRIGGERED' }, ({ payload }) => {
        if (payload) {
          applyTriggeredEmergency(payload as SqpCodeCallLog);
        }
      })
      .on('broadcast', { event: 'CODE_CALL_ENDED' }, ({ payload }) => {
        applyEndedEmergency(
          payload as { id?: string; resolvedBy?: string; resolvedAt?: string } | undefined
        );
      })
      .subscribe();

    emergencyChannelRef.current = emergencyChannel;

    // Resilient auto-refresh fallback (4s while visible + instant refresh on focus/online)
    const pollInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchFromSupabase();
      }
    }, 4000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        fetchFromSupabase();
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('online', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      window.clearInterval(pollInterval);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('online', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      bcRef.current?.close();
      emergencyBcRef.current?.close();
      supabase?.removeChannel(channel);
      supabase?.removeChannel(emergencyChannel);
    };
  }, [fetchFromSupabase]);

  const persistLocal = useCallback(
    (nextQueues?: SqpQueue[], nextLogs?: SqpQueueLog[], nextCodeCalls?: SqpCodeCallLog[]) => {
      if (nextQueues) {
        setQueues(nextQueues);
        writeLocal(STORAGE_QUEUES_KEY, nextQueues);
      }
      if (nextLogs) {
        setLogs(nextLogs);
        writeLocal(STORAGE_LOGS_KEY, nextLogs);
      }
      if (nextCodeCalls) {
        setCodeCalls(nextCodeCalls);
        writeLocal(STORAGE_CODE_CALL_KEY, nextCodeCalls);
      }
      emitBroadcast({
        type: 'QUEUE_SYNC',
        stationCode: 'TRIAGE_GATE',
        timestamp: Date.now(),
      });
    },
    [emitBroadcast]
  );

  const appendLog = useCallback(
    async (entry: Omit<SqpQueueLog, 'id' | 'created_at'>) => {
      const fullLog: SqpQueueLog = {
        ...entry,
        id: generateUuid(),
        created_at: new Date().toISOString(),
      };
      if (isSupabaseConfigured && supabase) {
        // sqp_queue_logs_action_type_check allows: CALL, RECALL, TRANSFER, SKIP, COMPLETE, CHANGE_TRIAGE
        const dbActionType =
          entry.action === 'TRIAGE_UPDATE'
            ? 'CHANGE_TRIAGE'
            : entry.action === 'ISSUE'
            ? null
            : entry.action;

        setLogs((prev) => [fullLog, ...prev].slice(0, 300));
        if (dbActionType) {
          const { error } = await supabase.from('sqp_queue_logs').insert([
            {
              id: fullLog.id,
              queue_id: entry.queue_id,
              action_type: dbActionType,
              from_station_code: entry.station_code,
              to_station_code: entry.target_station_code ?? null,
              skipped_over_queue: entry.skipped_over_queue ?? null,
              triage_level_snapshot: entry.triage_level,
              performed_by: entry.staff_name,
              created_at: fullLog.created_at,
            },
          ]);
          if (error) {
            console.error('[SMART Q P] sqp_queue_logs insert error:', error.message);
          }
        }
      } else {
        const next = [fullLog, ...readLocal<SqpQueueLog[]>(STORAGE_LOGS_KEY, [])].slice(0, 300);
        persistLocal(undefined, next, undefined);
      }
    },
    [persistLocal]
  );

  const issueQueue = useCallback(
    async (
      prefix: ClinicPrefix,
      triageLevel: TriageLevel,
      assignedRoomCode: StationCode,
      staffName: string
    ) => {
      const existingSamePrefix = queues.filter((q) => q.clinic_prefix === prefix);
      const maxNum = existingSamePrefix.reduce((max, q) => {
        const numeric = parseInt(q.queue_number.replace(/^[A-Z]/, ''), 10);
        return Number.isNaN(numeric) ? max : Math.max(max, numeric);
      }, prefix === 'E' ? 0 : 40);
      const nextDigits = String(maxNum + 1).padStart(3, '0');
      const queueNumber = `${prefix}${nextDigits}`;

      const newQueue: SqpQueue = {
        id: generateUuid(),
        queue_number: queueNumber,
        clinic_prefix: prefix,
        triage_level: triageLevel,
        status: 'WAITING',
        current_station_code: assignedRoomCode,
        assigned_room_code: assignedRoomCode,
        created_at: new Date().toISOString(),
      };

      if (isSupabaseConfigured && supabase) {
        setQueues((prev) => [...prev, newQueue]);
        const { error } = await supabase.from('sqp_queues').insert([
          {
            id: newQueue.id,
            service_date: getBangkokDateStr(),
            queue_number: newQueue.queue_number,
            clinic_prefix: toDbPrefix(prefix),
            triage_level: triageLevel,
            status: toDbStatus('WAITING'),
            current_station_code: assignedRoomCode,
            assigned_room_code: assignedRoomCode,
            created_at: newQueue.created_at,
          },
        ]);
        if (error) {
          console.error('[SMART Q P] sqp_queues insert error:', error.message);
        }
        emitBroadcast({
          type: 'QUEUE_SYNC',
          stationCode: assignedRoomCode,
          timestamp: Date.now(),
        });
      } else {
        persistLocal([...queues, newQueue]);
      }

      await appendLog({
        queue_id: newQueue.id,
        queue_number: newQueue.queue_number,
        triage_level: newQueue.triage_level,
        action: 'ISSUE',
        station_code: assignedRoomCode,
        staff_name: staffName,
      });

      return newQueue;
    },
    [queues, persistLocal, appendLog, emitBroadcast]
  );

  const callQueue = useCallback(
    async (
      queue: SqpQueue,
      stationCode: StationCode,
      staffName: string,
      skippedOverQueueNumber?: string
    ) => {
      const nowIso = new Date().toISOString();
      const nowMs = Date.now();
      const targetRoom =
        stationCode === 'TRIAGE_GATE' || (stationCode as string) === 'ROUTING_01'
          ? queue.assigned_room_code
          : stationCode;
      const tvZone = getTvZoneForStation(targetRoom);
      const waitSec = Math.max(
        0,
        Math.round((nowMs - new Date(queue.created_at).getTime()) / 1000)
      );

      const applyCallToList = (list: SqpQueue[]) =>
        list.map((q) => {
          if (q.status === 'SERVING' && q.assigned_room_code === targetRoom) {
            const prevServiceSec = q.called_at
              ? Math.max(0, Math.round((nowMs - new Date(q.called_at).getTime()) / 1000))
              : null;
            return {
              ...q,
              status: 'COMPLETED' as const,
              completed_at: nowIso,
              service_time_sec: prevServiceSec,
            };
          }
          if (q.id === queue.id) {
            return {
              ...q,
              status: 'SERVING' as const,
              called_at: nowIso,
              wait_time_sec: waitSec,
              current_station_code: targetRoom,
              assigned_room_code: targetRoom,
              called_by_staff: staffName,
            };
          }
          return q;
        });

      if (isSupabaseConfigured && supabase) {
        setQueues((prev) => applyCallToList(prev));

        const { error: errComplete } = await supabase
          .from('sqp_queues')
          .update({ status: toDbStatus('COMPLETED'), completed_at: nowIso })
          .eq('status', toDbStatus('SERVING'))
          .eq('assigned_room_code', targetRoom);
        if (errComplete) {
          console.error('[SMART Q P] sqp_queues complete previous error:', errComplete.message);
        }

        const { error: errCall } = await supabase
          .from('sqp_queues')
          .update({
            status: toDbStatus('SERVING'),
            called_at: nowIso,
            current_station_code: targetRoom,
            assigned_room_code: targetRoom,
          })
          .eq('id', queue.id);
        if (errCall) {
          console.error('[SMART Q P] sqp_queues call error:', errCall.message);
        }
      } else {
        persistLocal(applyCallToList(queues));
      }

      if (skippedOverQueueNumber) {
        await appendLog({
          queue_id: queue.id,
          queue_number: queue.queue_number,
          triage_level: queue.triage_level,
          action: 'SKIP',
          station_code: stationCode,
          skipped_over_queue: skippedOverQueueNumber,
          staff_name: staffName,
        });
      }

      await appendLog({
        queue_id: queue.id,
        queue_number: queue.queue_number,
        triage_level: queue.triage_level,
        action: 'CALL',
        station_code: stationCode,
        target_station_code: targetRoom,
        staff_name: staffName,
      });

      emitBroadcast({
        type: 'CALL',
        stationCode,
        targetRoomCode: targetRoom,
        tvZone,
        queueNumber: queue.queue_number,
        triageLevel: queue.triage_level,
        staffName,
        timestamp: Date.now(),
      });
    },
    [queues, persistLocal, appendLog, emitBroadcast]
  );

  const recallQueue = useCallback(
    async (queue: SqpQueue, stationCode: StationCode, staffName: string) => {
      const targetRoom =
        stationCode === 'TRIAGE_GATE' ? queue.assigned_room_code : stationCode;
      const tvZone = getTvZoneForStation(targetRoom);

      await appendLog({
        queue_id: queue.id,
        queue_number: queue.queue_number,
        triage_level: queue.triage_level,
        action: 'RECALL',
        station_code: stationCode,
        target_station_code: targetRoom,
        staff_name: staffName,
      });

      emitBroadcast({
        type: 'RECALL',
        stationCode,
        targetRoomCode: targetRoom,
        tvZone,
        queueNumber: queue.queue_number,
        triageLevel: queue.triage_level,
        staffName,
        timestamp: Date.now(),
      });
    },
    [appendLog, emitBroadcast]
  );

  const completeQueue = useCallback(
    async (queue: SqpQueue, stationCode: StationCode, staffName: string) => {
      const nowIso = new Date().toISOString();
      const nowMs = Date.now();
      const serviceSec = queue.called_at
        ? Math.max(0, Math.round((nowMs - new Date(queue.called_at).getTime()) / 1000))
        : null;
      if (isSupabaseConfigured && supabase) {
        setQueues((prev) =>
          prev.map((q) =>
            q.id === queue.id
              ? { ...q, status: 'COMPLETED' as const, completed_at: nowIso, service_time_sec: serviceSec }
              : q
          )
        );
        const { error } = await supabase
          .from('sqp_queues')
          .update({
            status: toDbStatus('COMPLETED'),
            completed_at: nowIso,
          })
          .eq('id', queue.id);
        if (error) {
          console.error('[SMART Q P] sqp_queues complete error:', error.message);
        }
        emitBroadcast({ type: 'QUEUE_SYNC', stationCode, timestamp: Date.now() });
      } else {
        const nextQueues = queues.map((q) =>
          q.id === queue.id
            ? {
                ...q,
                status: 'COMPLETED' as const,
                completed_at: nowIso,
                service_time_sec: serviceSec,
              }
            : q
        );
        persistLocal(nextQueues);
      }

      await appendLog({
        queue_id: queue.id,
        queue_number: queue.queue_number,
        triage_level: queue.triage_level,
        action: 'COMPLETE',
        station_code: stationCode,
        staff_name: staffName,
      });
    },
    [queues, persistLocal, appendLog]
  );

  const transferQueue = useCallback(
    async (
      queue: SqpQueue,
      targetRoomCode: StationCode,
      currentStationCode: StationCode,
      staffName: string
    ) => {
      if (isSupabaseConfigured && supabase) {
        setQueues((prev) =>
          prev.map((q) =>
            q.id === queue.id
              ? {
                  ...q,
                  status: 'WAITING' as const,
                  current_station_code: targetRoomCode,
                  assigned_room_code: targetRoomCode,
                }
              : q
          )
        );
        const { error } = await supabase
          .from('sqp_queues')
          .update({
            status: toDbStatus('WAITING'),
            current_station_code: targetRoomCode,
            assigned_room_code: targetRoomCode,
          })
          .eq('id', queue.id);
        if (error) {
          console.error('[SMART Q P] sqp_queues transfer error:', error.message);
        }
        emitBroadcast({ type: 'QUEUE_SYNC', stationCode: targetRoomCode, timestamp: Date.now() });
      } else {
        const nextQueues = queues.map((q) =>
          q.id === queue.id
            ? {
                ...q,
                status: 'WAITING' as const,
                current_station_code: targetRoomCode,
                assigned_room_code: targetRoomCode,
              }
            : q
        );
        persistLocal(nextQueues);
      }

      await appendLog({
        queue_id: queue.id,
        queue_number: queue.queue_number,
        triage_level: queue.triage_level,
        action: 'TRANSFER',
        station_code: currentStationCode,
        target_station_code: targetRoomCode,
        staff_name: staffName,
      });
    },
    [queues, persistLocal, appendLog]
  );

  const updateTriageLevel = useCallback(
    async (
      queue: SqpQueue,
      newTriage: TriageLevel,
      stationCode: StationCode,
      staffName: string
    ) => {
      if (queue.triage_level === newTriage) return;
      if (isSupabaseConfigured && supabase) {
        setQueues((prev) =>
          prev.map((q) => (q.id === queue.id ? { ...q, triage_level: newTriage } : q))
        );
        const { error } = await supabase
          .from('sqp_queues')
          .update({ triage_level: newTriage })
          .eq('id', queue.id);
        if (error) {
          console.error('[SMART Q P] sqp_queues triage update error:', error.message);
        }
        emitBroadcast({ type: 'QUEUE_SYNC', stationCode, timestamp: Date.now() });
      } else {
        const nextQueues = queues.map((q) =>
          q.id === queue.id ? { ...q, triage_level: newTriage } : q
        );
        persistLocal(nextQueues);
      }

      await appendLog({
        queue_id: queue.id,
        queue_number: queue.queue_number,
        triage_level: newTriage,
        action: 'TRIAGE_UPDATE',
        station_code: stationCode,
        staff_name: staffName,
      });
    },
    [queues, persistLocal, appendLog]
  );

  const triggerCodeCall = useCallback(
    async (params: {
      code: EmergencyCodeDefinition;
      stationCode: StationCode;
      staffName: string;
      note?: string;
    }) => {
      const record: SqpCodeCallLog = {
        id: generateUuid(),
        code_type: params.code.code_type,
        code_title_th: params.code.code_title_th,
        code_title_en: params.code.code_title_en,
        badge_color: params.code.badge_color,
        station_code: params.stationCode,
        station_name_th: getStationNameTh(params.stationCode),
        triggered_by: params.staffName,
        staff_name: params.staffName,
        note: params.note?.trim() || null,
        status: 'ACTIVE',
        is_active: true,
        triggered_at: new Date().toISOString(),
      };

      // 1. 0ms Optimistic Local State + Audio BEFORE any network call
      const nextCalls = [record, ...codeCalls.filter((c) => c.id !== record.id)];
      setActiveCodeCall(record);
      setCodeCalls(nextCalls);
      if (!isSupabaseConfigured) {
        writeLocal(STORAGE_CODE_CALL_KEY, nextCalls);
      }

      onBroadcastRef.current?.({
        type: 'CODE_CALL',
        stationCode: params.stationCode,
        staffName: params.staffName,
        codeCall: record,
        timestamp: Date.now(),
      });

      // 2. Instant <50ms Cross-Screen Broadcast (Supabase Realtime + Browser BroadcastChannel)
      emergencyBcRef.current?.postMessage({ type: 'TRIGGER', payload: record });
      emergencyChannelRef.current?.send({
        type: 'broadcast',
        event: 'CODE_CALL_TRIGGERED',
        payload: record,
      });

      // 3. Persist to Supabase in background (only columns present in sqp_code_call_logs)
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.from('sqp_code_call_logs').insert([
          {
            id: record.id,
            code_type: record.code_type,
            code_title_th: record.code_title_th,
            code_title_en: record.code_title_en,
            badge_color: record.badge_color,
            station_code: record.station_code,
            station_name_th: record.station_name_th,
            triggered_by: record.triggered_by,
            note: record.note ?? null,
            is_active: true,
            triggered_at: record.triggered_at,
          },
        ]);
        if (error) {
          console.error('[SMART Q P] sqp_code_call_logs insert error:', error.message);
        }
      }
    },
    [codeCalls]
  );

  const resolveCodeCall = useCallback(
    async (codeCallId: string, resolvedBy: string) => {
      const nowIso = new Date().toISOString();

      // 1. 0ms Optimistic Kill-Switch & Clear BEFORE awaiting DB
      stopAllCodeCallAudioAndTimers();
      setActiveCodeCall(null);

      const nextCalls = codeCalls.map((c) =>
        c.id === codeCallId
          ? {
              ...c,
              is_active: false,
              status: 'ENDED' as const,
              resolved_at: nowIso,
              resolved_by: resolvedBy,
            }
          : c
      );
      setCodeCalls(nextCalls);
      if (!isSupabaseConfigured) {
        writeLocal(STORAGE_CODE_CALL_KEY, nextCalls);
      }

      onBroadcastRef.current?.({
        type: 'CODE_CALL_RESOLVE',
        stationCode: 'TRIAGE_GATE',
        timestamp: Date.now(),
      });

      // 2. Instant <50ms Cross-Screen Broadcast
      const endPayload = { id: codeCallId, resolvedBy, resolvedAt: nowIso };
      emergencyBcRef.current?.postMessage({ type: 'END', payload: endPayload });
      emergencyChannelRef.current?.send({
        type: 'broadcast',
        event: 'CODE_CALL_ENDED',
        payload: endPayload,
      });

      // 3. Database UPDATE (status: 'ENDED', never DELETE)
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase
          .from('sqp_code_call_logs')
          .update({
            is_active: false,
            status: 'ENDED',
            resolved_at: nowIso,
            resolved_by: resolvedBy,
          })
          .eq('id', codeCallId);
        if (error) {
          await supabase
            .from('sqp_code_call_logs')
            .update({ is_active: false, resolved_at: nowIso, resolved_by: resolvedBy })
            .eq('id', codeCallId);
        }
      }
    },
    [codeCalls]
  );

  const waitingQueues = useMemo(
    () => sortQueuesByTriagePriority(queues.filter((q) => q.status === 'WAITING')),
    [queues]
  );

  const triageSummary: LiveTriageSummary = useMemo(() => {
    const summary: LiveTriageSummary = { RED: 0, YELLOW: 0, GREEN: 0, WHITE: 0, total: 0 };
    for (const q of waitingQueues) {
      summary[q.triage_level] += 1;
      summary.total += 1;
    }
    return summary;
  }, [waitingQueues]);

  return {
    stations,
    queues,
    waitingQueues,
    triageSummary,
    logs,
    codeCalls,
    activeCodeCall,
    isOnline,
    loading,
    issueQueue,
    callQueue,
    recallQueue,
    completeQueue,
    transferQueue,
    updateTriageLevel,
    triggerCodeCall,
    resolveCodeCall,
  };
}
