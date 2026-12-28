import type { ClinicPrefix, SqpQueue, StationCode, TriageLevel } from '../types/sqp';

export interface TriageMeta {
  level: TriageLevel;
  priority: number;
  labelTh: string;
  labelEn: string;
  shortTh: string;
  targetMinutes: number | null;
  badgeClass: string;
  barClass: string;
  dotClass: string;
  popoverHeaderClass: string;
}

export const TRIAGE_CONFIG: Record<TriageLevel, TriageMeta> = {
  RED: {
    level: 'RED',
    priority: 1,
    labelTh: 'วิกฤต',
    labelEn: 'CRITICAL',
    shortTh: 'วิกฤต',
    targetMinutes: 0,
    badgeClass: 'bg-[#DC2626] text-white border border-[#DC2626]',
    barClass: 'bg-[#DC2626]',
    dotClass: 'bg-[#DC2626]',
    popoverHeaderClass: 'bg-[#DC2626] text-white',
  },
  YELLOW: {
    level: 'YELLOW',
    priority: 2,
    labelTh: 'เร่งด่วน',
    labelEn: 'URGENT',
    shortTh: 'เร่งด่วน',
    targetMinutes: 15,
    badgeClass: 'bg-[#FACC15] text-[#111827] border border-[#EAB308]',
    barClass: 'bg-[#FACC15]',
    dotClass: 'bg-[#FACC15]',
    popoverHeaderClass: 'bg-[#FACC15] text-[#111827]',
  },
  GREEN: {
    level: 'GREEN',
    priority: 3,
    labelTh: 'ไม่รุนแรง',
    labelEn: 'LESS URGENT',
    shortTh: 'ไม่รุนแรง',
    targetMinutes: null,
    badgeClass: 'bg-[#16A34A] text-white border border-[#16A34A]',
    barClass: 'bg-[#16A34A]',
    dotClass: 'bg-[#16A34A]',
    popoverHeaderClass: 'bg-[#16A34A] text-white',
  },
  WHITE: {
    level: 'WHITE',
    priority: 4,
    labelTh: 'ทั่วไป',
    labelEn: 'NON-URGENT',
    shortTh: 'ทั่วไป',
    targetMinutes: null,
    badgeClass: 'bg-white text-[#0F2C59] border-[1.5px] border-[#4B5563]',
    barClass: 'bg-[#9CA3AF]',
    dotClass: 'bg-white border-[1.5px] border-[#4B5563]',
    popoverHeaderClass: 'bg-white text-[#0F2C59] border-b-2 border-[#4B5563]',
  },
};

export const TRIAGE_ORDER: TriageLevel[] = ['RED', 'YELLOW', 'GREEN', 'WHITE'];

export const CLINIC_PREFIX_LABELS: Record<ClinicPrefix, { th: string; en: string }> = {
  '': { th: 'ผู้ป่วยนอกทั่วไป (OPD)', en: 'General OPD' },
  E: { th: 'ห้องฉุกเฉิน (ER)', en: 'Emergency Room' },
  A: { th: 'ห้องแยกโรค (Isolation)', en: 'Isolation Room' },
  T: { th: 'ห้องหัตถการ (Treatment)', en: 'Treatment Room' },
  N: { th: 'คลินิกโรคเรื้อรัง (NCD)', en: 'Chronic Disease / NCD' },
};

export function sortQueuesByTriagePriority(queues: SqpQueue[]): SqpQueue[] {
  return [...queues].sort((a, b) => {
    const pDiff = TRIAGE_CONFIG[a.triage_level].priority - TRIAGE_CONFIG[b.triage_level].priority;
    if (pDiff !== 0) return pDiff;
    return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
  });
}

export function getWaitMinutes(createdAt: string, nowMs: number = Date.now()): number {
  const diff = Math.max(0, nowMs - new Date(createdAt).getTime());
  return Math.floor(diff / 60000);
}

export function formatWaitDuration(createdAt: string, nowMs: number = Date.now()): string {
  const totalSec = Math.max(0, Math.floor((nowMs - new Date(createdAt).getTime()) / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function isYellowOverdue(queue: SqpQueue, nowMs: number = Date.now()): boolean {
  return queue.triage_level === 'YELLOW' && getWaitMinutes(queue.created_at, nowMs) >= 15;
}

export function formatThaiDateTime(date: Date = new Date()): string {
  const thaiMonths = [
    'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
    'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.',
  ];
  const day = date.getDate();
  const month = thaiMonths[date.getMonth()];
  const year = date.getFullYear() + 543;
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${day} ${month} ${year} • ${hh}:${mm} น.`;
}

export function getDestinationPrompt(roomCode: StationCode): { th: string; en: string; speechTh: string } {
  switch (roomCode) {
    case 'ER_ROOM':
      return {
        th: 'เชิญห้อง ER',
        en: 'PLEASE PROCEED TO ER ROOM',
        speechTh: 'ห้องอีอาร์',
      };
    case 'ISOLATION_ROOM':
      return {
        th: 'เชิญห้องแยกโรค',
        en: 'PLEASE PROCEED TO ISOLATION ROOM',
        speechTh: 'ห้องแยกโรค',
      };
    case 'EXAM_01':
      return {
        th: 'เชิญห้องตรวจที่ 1',
        en: 'PLEASE PROCEED TO EXAM ROOM 1',
        speechTh: 'ห้องตรวจที่ 1',
      };
    case 'EXAM_02':
      return {
        th: 'เชิญห้องตรวจที่ 2',
        en: 'PLEASE PROCEED TO EXAM ROOM 2',
        speechTh: 'ห้องตรวจที่ 2',
      };
    case 'TREATMENT_ROOM':
      return {
        th: 'เชิญห้องหัตถการ',
        en: 'PLEASE PROCEED TO TREATMENT ROOM',
        speechTh: 'ห้องหัตถการ',
      };
    case 'POST_EXAM':
      return {
        th: 'เชิญจุดหลังพบแพทย์',
        en: 'PLEASE PROCEED TO POST-EXAM DESK',
        speechTh: 'จุดหลังพบแพทย์',
      };
    case 'PHARMACY':
      return {
        th: 'เชิญห้องยา',
        en: 'PLEASE PROCEED TO PHARMACY',
        speechTh: 'ห้องยา',
      };
    case 'FINANCE':
      return {
        th: 'เชิญห้องการเงิน',
        en: 'PLEASE PROCEED TO FINANCE',
        speechTh: 'ห้องการเงิน',
      };
    case 'TRIAGE_GATE':
    default:
      return {
        th: 'เชิญจุดคัดกรอง',
        en: 'PLEASE PROCEED TO TRIAGE GATE',
        speechTh: 'จุดคัดกรอง',
      };
  }
}
