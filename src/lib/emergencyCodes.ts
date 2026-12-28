import type { EmergencyCodeType } from '../types/sqp';

export interface EmergencyCodeDefinition {
  code_type: EmergencyCodeType;
  code_title_th: string;
  code_title_en: string;
  badge_color: string;
}

export const HOSPITAL_EMERGENCY_CODES: EmergencyCodeDefinition[] = [
  {
    code_type: 'CODE BLUE',
    code_title_th: 'ผู้ป่วยหัวใจหยุดเต้น',
    code_title_en: 'CPR / Cardiac Arrest',
    badge_color: '#1D4ED8',
  },
  {
    code_type: 'CODE RED',
    code_title_th: 'เหตุเพลิงไหม้',
    code_title_en: 'Fire Emergency',
    badge_color: '#DC2626',
  },
  {
    code_type: 'CODE PINK',
    code_title_th: 'เด็กหาย',
    code_title_en: 'Infant-Child Abduction',
    badge_color: '#DB2777',
  },
  {
    code_type: 'CODE GREY / WHITE',
    code_title_th: 'เหตุทะเลาะวิวาท / บุคคลคลุ้มคลั่ง',
    code_title_en: 'Combative Person / Security',
    badge_color: '#4B5563',
  },
  {
    code_type: 'CODE BLACK',
    code_title_th: 'วัตถุต้องสงสัย',
    code_title_en: 'Bomb Threat / Suspicious Object',
    badge_color: '#111827',
  },
  {
    code_type: 'CODE ORANGE',
    code_title_th: 'สารเคมีรั่วไหล',
    code_title_en: 'Hazmat Spill',
    badge_color: '#EA580C',
  },
  {
    code_type: 'CODE YELLOW',
    code_title_th: 'อุบัติเหตุหมู่',
    code_title_en: 'Mass Casualty / Disaster',
    badge_color: '#D97706',
  },
  {
    code_type: 'CODE GREEN',
    code_title_th: 'อพยพเคลื่อนย้ายผู้ป่วย',
    code_title_en: 'Evacuation',
    badge_color: '#16A34A',
  },
];
