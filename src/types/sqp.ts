export type TriageLevel = 'RED' | 'YELLOW' | 'GREEN' | 'WHITE';

export type ClinicPrefix = '' | 'E' | 'A' | 'T' | 'N';

export type QueueStatus =
  | 'WAITING'
  | 'SERVING'
  | 'COMPLETED'
  | 'SKIPPED'
  | 'CANCELLED';

export type TvZoneCode =
  | 'TV_ZONE_1_ER'
  | 'TV_ZONE_2_OPD'
  | 'TV_ZONE_3_PHARM_FIN';

export type StationCode =
  | 'TRIAGE_GATE'
  | 'ER_ROOM'
  | 'ISOLATION_ROOM'
  | 'EXAM_01'
  | 'EXAM_02'
  | 'TREATMENT_ROOM'
  | 'POST_EXAM'
  | 'PHARMACY'
  | 'FINANCE';

export interface SqpStation {
  id: string;
  station_code: StationCode;
  tv_zone: TvZoneCode | null;
  name_th: string;
  name_en: string;
  department_th: string;
  department_en: string;
  is_staff_eligible: boolean;
  is_transfer_eligible: boolean;
  sort_order: number;
}

export interface TvZoneConfig {
  zone_code: TvZoneCode;
  card_title_th: string;
  sub_stations_summary_th: string;
  header_title: string;
  stations: StationCode[];
}

export interface SqpQueue {
  id: string;
  queue_number: string;
  clinic_prefix: ClinicPrefix;
  triage_level: TriageLevel;
  status: QueueStatus;
  current_station_code: StationCode;
  assigned_room_code: StationCode;
  patient_note?: string | null;
  created_at: string;
  called_at?: string | null;
  completed_at?: string | null;
  wait_time_sec?: number | null;
  service_time_sec?: number | null;
  called_by_staff?: string | null;
}

export interface SqpQueueLog {
  id: string;
  queue_id: string;
  queue_number: string;
  triage_level: TriageLevel;
  action: 'ISSUE' | 'CALL' | 'RECALL' | 'COMPLETE' | 'TRANSFER' | 'SKIP' | 'TRIAGE_UPDATE';
  station_code: StationCode;
  target_station_code?: StationCode | null;
  skipped_over_queue?: string | null;
  staff_name?: string | null;
  created_at: string;
}

export type EmergencyCodeType =
  | 'CODE BLUE'
  | 'CODE RED'
  | 'CODE PINK'
  | 'CODE GREY / WHITE'
  | 'CODE BLACK'
  | 'CODE ORANGE'
  | 'CODE YELLOW'
  | 'CODE GREEN';

export interface SqpCodeCallLog {
  id: string;
  code_type: EmergencyCodeType;
  code_title_th: string;
  code_title_en: string;
  badge_color: string;
  station_code: StationCode;
  station_name_th: string;
  triggered_by: string;
  staff_name?: string;
  note?: string | null;
  status?: 'ACTIVE' | 'ENDED';
  is_active: boolean;
  triggered_at: string;
  resolved_at?: string | null;
  resolved_by?: string | null;
}

export interface SqpStaffRole {
  id: string;
  user_id?: string | null;
  email?: string | null;
  username: string;
  full_name: string;
  role_title?: string | null;
  default_station_code: StationCode;
  face_descriptor?: number[] | null;
  face_enabled?: boolean;
}

export interface LiveTriageSummary {
  RED: number;
  YELLOW: number;
  GREEN: number;
  WHITE: number;
  total: number;
}

export interface BroadcastEvent {
  type: 'CALL' | 'RECALL' | 'CODE_CALL' | 'CODE_CALL_RESOLVE' | 'QUEUE_SYNC';
  stationCode: StationCode;
  targetRoomCode?: StationCode;
  tvZone?: TvZoneCode | null;
  queueNumber?: string;
  triageLevel?: TriageLevel;
  staffName?: string;
  codeCall?: SqpCodeCallLog;
  timestamp: number;
}
