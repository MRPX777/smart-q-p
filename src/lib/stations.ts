import type { SqpStation, StationCode, TvZoneCode, TvZoneConfig } from '../types/sqp';

export const TV_ZONES: TvZoneConfig[] = [
  {
    zone_code: 'TV_ZONE_1_ER',
    card_title_th: 'ทีวีเครื่องที่ 1: จุด ER',
    sub_stations_summary_th: 'ห้อง ER • ห้องแยกโรค',
    header_title: 'จุด ER และห้องแยกโรค (EMERGENCY & ISOLATION)',
    stations: ['ER_ROOM', 'ISOLATION_ROOM'],
  },
  {
    zone_code: 'TV_ZONE_2_OPD',
    card_title_th: 'ทีวีเครื่องที่ 2: หน้าห้องตรวจ',
    sub_stations_summary_th: 'ห้องตรวจที่ 1 • ห้องตรวจที่ 2 • ห้องหัตถการ • หลังพบแพทย์',
    header_title: 'แผนกผู้ป่วยนอก • หน้าห้องตรวจ (OPD EXAM ZONE)',
    stations: ['EXAM_01', 'EXAM_02', 'TREATMENT_ROOM', 'POST_EXAM'],
  },
  {
    zone_code: 'TV_ZONE_3_PHARM_FIN',
    card_title_th: 'ทีวีเครื่องที่ 3: ห้องยาและการเงิน',
    sub_stations_summary_th: 'ห้องยา • ห้องการเงิน',
    header_title: 'จุดบริการห้องยาและการเงิน (PHARMACY & FINANCE)',
    stations: ['PHARMACY', 'FINANCE'],
  },
];

export const TV_ZONE_MAP: Record<TvZoneCode, TvZoneConfig> = TV_ZONES.reduce(
  (acc, z) => {
    acc[z.zone_code] = z;
    return acc;
  },
  {} as Record<TvZoneCode, TvZoneConfig>
);

export const DEFAULT_STATIONS: SqpStation[] = [
  {
    id: 'st-triage-gate',
    station_code: 'TRIAGE_GATE',
    tv_zone: null,
    name_th: 'จุดคัดกรอง / แยกห้องตรวจ',
    name_en: 'TRIAGE GATE',
    department_th: 'แผนกผู้ป่วยนอก',
    department_en: 'GENERAL OPD',
    is_staff_eligible: true,
    is_transfer_eligible: false,
    sort_order: 0,
  },
  {
    id: 'st-er-room',
    station_code: 'ER_ROOM',
    tv_zone: 'TV_ZONE_1_ER',
    name_th: 'ห้อง ER',
    name_en: 'ER ROOM',
    department_th: 'จุด ER และห้องแยกโรค',
    department_en: 'EMERGENCY & ISOLATION',
    is_staff_eligible: true,
    is_transfer_eligible: true,
    sort_order: 1,
  },
  {
    id: 'st-isolation-room',
    station_code: 'ISOLATION_ROOM',
    tv_zone: 'TV_ZONE_1_ER',
    name_th: 'ห้องแยกโรค',
    name_en: 'ISOLATION ROOM',
    department_th: 'จุด ER และห้องแยกโรค',
    department_en: 'EMERGENCY & ISOLATION',
    is_staff_eligible: true,
    is_transfer_eligible: true,
    sort_order: 2,
  },
  {
    id: 'st-exam-01',
    station_code: 'EXAM_01',
    tv_zone: 'TV_ZONE_2_OPD',
    name_th: 'ห้องตรวจที่ 1',
    name_en: 'EXAM ROOM 1',
    department_th: 'แผนกผู้ป่วยนอก',
    department_en: 'OPD EXAM ZONE',
    is_staff_eligible: true,
    is_transfer_eligible: true,
    sort_order: 3,
  },
  {
    id: 'st-exam-02',
    station_code: 'EXAM_02',
    tv_zone: 'TV_ZONE_2_OPD',
    name_th: 'ห้องตรวจที่ 2',
    name_en: 'EXAM ROOM 2',
    department_th: 'แผนกผู้ป่วยนอก',
    department_en: 'OPD EXAM ZONE',
    is_staff_eligible: true,
    is_transfer_eligible: true,
    sort_order: 4,
  },
  {
    id: 'st-treatment-room',
    station_code: 'TREATMENT_ROOM',
    tv_zone: 'TV_ZONE_2_OPD',
    name_th: 'ห้องหัตถการ',
    name_en: 'TREATMENT ROOM',
    department_th: 'แผนกผู้ป่วยนอก',
    department_en: 'OPD EXAM ZONE',
    is_staff_eligible: true,
    is_transfer_eligible: true,
    sort_order: 5,
  },
  {
    id: 'st-post-exam',
    station_code: 'POST_EXAM',
    tv_zone: 'TV_ZONE_2_OPD',
    name_th: 'จุดหลังพบแพทย์',
    name_en: 'POST-EXAM DESK',
    department_th: 'แผนกผู้ป่วยนอก',
    department_en: 'OPD EXAM ZONE',
    is_staff_eligible: true,
    is_transfer_eligible: true,
    sort_order: 6,
  },
  {
    id: 'st-pharmacy',
    station_code: 'PHARMACY',
    tv_zone: 'TV_ZONE_3_PHARM_FIN',
    name_th: 'ห้องยา',
    name_en: 'PHARMACY',
    department_th: 'ห้องยาและการเงิน',
    department_en: 'PHARMACY & FINANCE',
    is_staff_eligible: true,
    is_transfer_eligible: true,
    sort_order: 7,
  },
  {
    id: 'st-finance',
    station_code: 'FINANCE',
    tv_zone: 'TV_ZONE_3_PHARM_FIN',
    name_th: 'ห้องการเงิน',
    name_en: 'FINANCE',
    department_th: 'ห้องยาและการเงิน',
    department_en: 'PHARMACY & FINANCE',
    is_staff_eligible: true,
    is_transfer_eligible: true,
    sort_order: 8,
  },
];

export const STATION_MAP: Record<StationCode, SqpStation> = DEFAULT_STATIONS.reduce(
  (acc, s) => {
    acc[s.station_code] = s;
    return acc;
  },
  {} as Record<StationCode, SqpStation>
);

export function getStationNameTh(code: StationCode): string {
  return STATION_MAP[code]?.name_th ?? code;
}

export function getTvZoneForStation(code: StationCode): TvZoneCode | null {
  return STATION_MAP[code]?.tv_zone ?? null;
}

export function getTvZoneShortLabel(zone: TvZoneCode): string {
  switch (zone) {
    case 'TV_ZONE_1_ER':
      return 'ทีวี 1: จุด ER';
    case 'TV_ZONE_2_OPD':
      return 'ทีวี 2: หน้าห้องตรวจ';
    case 'TV_ZONE_3_PHARM_FIN':
      return 'ทีวี 3: ห้องยาและการเงิน';
  }
}
