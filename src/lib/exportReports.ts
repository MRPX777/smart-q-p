import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getStationNameTh } from './stations';
import { CLINIC_PREFIX_LABELS, formatThaiDateTime, TRIAGE_CONFIG } from './triage';
import type { SqpCodeCallLog, SqpQueue, SqpQueueLog } from '../types/sqp';

const BANGKOK_TZ = 'Asia/Bangkok';

function formatBangkokDate(iso?: string | null): string {
  if (!iso) return '-';
  return new Intl.DateTimeFormat('th-TH', {
    timeZone: BANGKOK_TZ,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(iso));
}

function formatBangkokTimeHM(iso?: string | null): string {
  if (!iso) return '-';
  const hhmm = new Intl.DateTimeFormat('en-GB', {
    timeZone: BANGKOK_TZ,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));
  return `${hhmm} น.`;
}

function formatBangkokTimeHMS(iso?: string | null): string {
  if (!iso) return '-';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: BANGKOK_TZ,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date(iso));
}

function computeWaitMinutes(q: SqpQueue, nowMs: number): number {
  if (typeof q.wait_time_sec === 'number' && q.wait_time_sec >= 0) {
    return Math.round(q.wait_time_sec / 60);
  }
  const startMs = new Date(q.created_at).getTime();
  const endMs = q.called_at ? new Date(q.called_at).getTime() : nowMs;
  return Math.max(0, Math.round((endMs - startMs) / 60000));
}

function computeServiceMinutes(q: SqpQueue): string {
  if (q.status !== 'COMPLETED') return '-';
  if (typeof q.service_time_sec === 'number' && q.service_time_sec >= 0) {
    return `${Math.round(q.service_time_sec / 60)}`;
  }
  if (q.called_at && q.completed_at) {
    const mins = Math.max(
      0,
      Math.round((new Date(q.completed_at).getTime() - new Date(q.called_at).getTime()) / 60000)
    );
    return `${mins}`;
  }
  return '-';
}

export function exportQueuesToExcel(
  queues: SqpQueue[],
  logs: SqpQueueLog[],
  codeCalls: SqpCodeCallLog[]
) {
  const wb = XLSX.utils.book_new();
  const nowMs = Date.now();

  // Sheet 1: สรุปภาพรวม
  const triageRows = (['RED', 'YELLOW', 'GREEN', 'WHITE'] as const).map((level) => {
    const list = queues.filter((q) => q.triage_level === level);
    const waiting = list.filter((q) => q.status === 'WAITING').length;
    const serving = list.filter((q) => q.status === 'SERVING').length;
    const completed = list.filter((q) => q.status === 'COMPLETED').length;
    return {
      'ระดับความรุนแรง (สพฉ.)': `${TRIAGE_CONFIG[level].labelTh} (${TRIAGE_CONFIG[level].labelEn})`,
      'รอรับบริการ': waiting,
      'กำลังให้บริการ': serving,
      'เสร็จสิ้น': completed,
      'รวมทั้งหมด': list.length,
    };
  });

  const room1Count = queues.filter((q) => q.assigned_room_code === 'EXAM_01').length;
  const room2Count = queues.filter((q) => q.assigned_room_code === 'EXAM_02').length;

  const summarySheetData = [
    {
      'ระดับความรุนแรง (สพฉ.)': 'โรงพยาบาลองค์การบริหารส่วนจังหวัดระยอง — รายงานสรุปคิว SMART Q P',
      'รอรับบริการ': '',
      'กำลังให้บริการ': '',
      'เสร็จสิ้น': '',
      'รวมทั้งหมด': formatThaiDateTime(),
    },
    ...triageRows,
    {
      'ระดับความรุนแรง (สพฉ.)': 'รวมทุกความรุนแรง',
      'รอรับบริการ': queues.filter((q) => q.status === 'WAITING').length,
      'กำลังให้บริการ': queues.filter((q) => q.status === 'SERVING').length,
      'เสร็จสิ้น': queues.filter((q) => q.status === 'COMPLETED').length,
      'รวมทั้งหมด': queues.length,
    },
    {
      'ระดับความรุนแรง (สพฉ.)': 'จำนวนผู้ป่วยห้องตรวจที่ 1',
      'รอรับบริการ': '',
      'กำลังให้บริการ': '',
      'เสร็จสิ้น': '',
      'รวมทั้งหมด': room1Count,
    },
    {
      'ระดับความรุนแรง (สพฉ.)': 'จำนวนผู้ป่วยห้องตรวจที่ 2',
      'รอรับบริการ': '',
      'กำลังให้บริการ': '',
      'เสร็จสิ้น': '',
      'รวมทั้งหมด': room2Count,
    },
  ];
  const wsSummary = XLSX.utils.json_to_sheet(summarySheetData);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'สรุปภาพรวม');

  // Sheet 2: รายละเอียดคิว (with full Asia/Bangkok timestamps matching PDF)
  const detailRows = queues.map((q) => ({
    'หมายเลขคิว': q.queue_number,
    'คลินิก': CLINIC_PREFIX_LABELS[q.clinic_prefix].th,
    'ระดับความรุนแรง': `${TRIAGE_CONFIG[q.triage_level].labelTh} (${TRIAGE_CONFIG[q.triage_level].labelEn})`,
    'สถานะ': q.status,
    'จุดบริการปัจจุบัน': getStationNameTh(q.current_station_code),
    'ห้องตรวจที่มอบหมาย': getStationNameTh(q.assigned_room_code),
    'วันที่': formatBangkokDate(q.created_at),
    'เวลาออกคิว': formatBangkokTimeHMS(q.created_at),
    'เวลาเรียก': q.status === 'WAITING' && !q.called_at ? '-' : formatBangkokTimeHMS(q.called_at),
    'เวลาเสร็จสิ้น':
      q.status !== 'COMPLETED' && !q.completed_at ? '-' : formatBangkokTimeHMS(q.completed_at),
    'เวลารอ (นาที)': computeWaitMinutes(q, nowMs),
    'ระยะเวลาตรวจ (นาที)': computeServiceMinutes(q),
  }));
  const wsDetail = XLSX.utils.json_to_sheet(detailRows);
  XLSX.utils.book_append_sheet(wb, wsDetail, 'รายละเอียดคิว');

  // Sheet 3: ประวัติข้ามคิวและฉุกเฉิน
  const skipLogs = logs
    .filter((l) => l.action === 'SKIP')
    .map((l) => ({
      'ประเภท': 'ข้ามคิว (SKIP)',
      'หมายเลขคิว': l.queue_number,
      'ข้ามคิวหมายเลข': l.skipped_over_queue ?? '-',
      'จุดบริการ': getStationNameTh(l.station_code),
      'เจ้าหน้าที่': l.staff_name ?? '-',
      'เวลาที่บันทึก': formatBangkokTimeHMS(l.created_at),
    }));

  const emergencyLogs = codeCalls.map((c) => ({
    'ประเภท': `${c.code_type || 'CODE CALL'} (${c.code_title_th || 'ฉุกเฉิน'})`,
    'หมายเลขคิว': '-',
    'ข้ามคิวหมายเลข': c.is_active ? 'กำลังแจ้งเตือน' : `ปิดเหตุแล้ว (${c.resolved_by ?? '-'})`,
    'จุดบริการ': c.station_name_th,
    'เจ้าหน้าที่': c.triggered_by || c.staff_name || '-',
    'หมายเหตุ': c.note ?? '-',
    'เวลาที่บันทึก': formatBangkokTimeHMS(c.triggered_at),
    'เวลาปิดเหตุ': c.resolved_at ? formatBangkokTimeHMS(c.resolved_at) : '-',
  }));

  const combinedLogs = [...skipLogs, ...emergencyLogs];
  const wsLogs = XLSX.utils.json_to_sheet(
    combinedLogs.length > 0
      ? combinedLogs
      : [
          {
            'ประเภท': 'ไม่มีประวัติข้ามคิวหรือ CODE CALL',
            'หมายเลขคิว': '-',
            'ข้ามคิวหมายเลข': '-',
            'จุดบริการ': '-',
            'เจ้าหน้าที่': '-',
            'เวลาที่บันทึก': '-',
          },
        ]
  );
  XLSX.utils.book_append_sheet(wb, wsLogs, 'ประวัติข้ามคิวและฉุกเฉิน');

  const dateStamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `SMART-Q-P_RayongPAO_${dateStamp}.xlsx`);
}

async function fetchAsBase64(url: string): Promise<string> {
  const res = await fetch(url);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export async function exportQueuesToPdf(queues: SqpQueue[], codeCalls: SqpCodeCallLog[] = []) {
  // A4 Landscape orientation (297mm x 210mm) so all 10 columns fit cleanly
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const nowMs = Date.now();

  // Embed Thai Sarabun font
  try {
    const [regB64, boldB64] = await Promise.all([
      fetchAsBase64('/fonts/Sarabun-Regular.ttf'),
      fetchAsBase64('/fonts/Sarabun-Bold.ttf'),
    ]);
    doc.addFileToVFS('Sarabun-Regular.ttf', regB64);
    doc.addFont('Sarabun-Regular.ttf', 'Sarabun', 'normal');
    doc.addFileToVFS('Sarabun-Bold.ttf', boldB64);
    doc.addFont('Sarabun-Bold.ttf', 'Sarabun', 'bold');
    doc.setFont('Sarabun', 'normal');
  } catch {
    // Fallback if font fetch fails
  }

  // Logo in header
  try {
    const logoB64 = await fetchAsBase64('/images/logo.png');
    doc.addImage(`data:image/png;base64,${logoB64}`, 'PNG', 14, 10, 16, 16);
  } catch {
    // Ignore if logo unavailable
  }

  doc.setTextColor(15, 44, 89);
  doc.setFont('Sarabun', 'bold');
  doc.setFontSize(16);
  doc.text('โรงพยาบาลองค์การบริหารส่วนจังหวัดระยอง', 34, 16);

  doc.setFontSize(12);
  doc.setFont('Sarabun', 'normal');
  doc.text('รายงานสรุปการให้บริการระบบบริหารคิวอัจฉริยะ (SMART Q P)', 34, 23);

  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`วันที่ออกรายงาน: ${formatThaiDateTime()}`, 283, 23, { align: 'right' });

  doc.setDrawColor(15, 44, 89);
  doc.setLineWidth(0.6);
  doc.line(14, 29, 283, 29);

  // KPI Summary by 4 Triage levels & Exam Room 1-2
  const redCount = queues.filter((q) => q.triage_level === 'RED').length;
  const yellowCount = queues.filter((q) => q.triage_level === 'YELLOW').length;
  const greenCount = queues.filter((q) => q.triage_level === 'GREEN').length;
  const whiteCount = queues.filter((q) => q.triage_level === 'WHITE').length;
  const room1Count = queues.filter((q) => q.assigned_room_code === 'EXAM_01').length;
  const room2Count = queues.filter((q) => q.assigned_room_code === 'EXAM_02').length;

  autoTable(doc, {
    startY: 33,
    head: [['สรุปตามระดับความรุนแรง (สพฉ.) & ห้องตรวจ', 'จำนวน (ราย)']],
    body: [
      ['วิกฤต / CRITICAL (สีแดง)', `${redCount}`],
      ['เร่งด่วน / URGENT (สีเหลือง)', `${yellowCount}`],
      ['ไม่รุนแรง / LESS URGENT (สีเขียว)', `${greenCount}`],
      ['ทั่วไป / NON-URGENT (สีขาว)', `${whiteCount}`],
      ['ห้องตรวจที่ 1 (EXAM ROOM 1)', `${room1Count}`],
      ['ห้องตรวจที่ 2 (EXAM ROOM 2)', `${room2Count}`],
      ['รวมคิวทั้งหมด', `${queues.length}`],
    ],
    styles: { font: 'Sarabun', fontSize: 9.5, cellPadding: 2 },
    headStyles: { fillColor: [15, 44, 89], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 14, right: 14 },
  });

  const afterKpiY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  // Detailed Table — Exact 10 columns in order
  autoTable(doc, {
    startY: afterKpiY,
    head: [
      [
        'คิว',
        'คลินิก',
        'ความรุนแรง (สพฉ.)',
        'สถานะ',
        'ห้องตรวจ/จุดบริการ',
        'เวลาออกคิว',
        'เวลาเรียก',
        'เวลาเสร็จสิ้น',
        'เวลารอ (นาที)',
        'ระยะเวลาตรวจ (นาที)',
      ],
    ],
    body: queues.map((q) => [
      q.queue_number,
      CLINIC_PREFIX_LABELS[q.clinic_prefix].th,
      `${TRIAGE_CONFIG[q.triage_level].labelTh} (${TRIAGE_CONFIG[q.triage_level].labelEn})`,
      q.status,
      getStationNameTh(q.assigned_room_code),
      formatBangkokTimeHM(q.created_at),
      q.status === 'WAITING' && !q.called_at ? '-' : formatBangkokTimeHM(q.called_at),
      q.status !== 'COMPLETED' && !q.completed_at ? '-' : formatBangkokTimeHM(q.completed_at),
      `${computeWaitMinutes(q, nowMs)}`,
      computeServiceMinutes(q),
    ]),
    styles: { font: 'Sarabun', fontSize: 9, cellPadding: 2 },
    headStyles: { fillColor: [15, 44, 89], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { halign: 'center', fontStyle: 'bold' },
      5: { halign: 'center' },
      6: { halign: 'center' },
      7: { halign: 'center' },
      8: { halign: 'center' },
      9: { halign: 'center' },
    },
    margin: { left: 14, right: 14 },
  });

  const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  let afterCodeY = finalY;

  if (codeCalls.length > 0) {
    autoTable(doc, {
      startY: finalY,
      head: [['รหัสฉุกเฉิน', 'รายละเอียด', 'จุดเกิดเหตุ', 'ผู้ประกาศ', 'เวลาประกาศ', 'สถานะ']],
      body: codeCalls.map((c) => [
        c.code_type || 'CODE CALL',
        c.code_title_th || 'ฉุกเฉิน',
        c.station_name_th,
        c.triggered_by || c.staff_name || '-',
        formatBangkokTimeHM(c.triggered_at),
        c.is_active ? 'กำลังแจ้งเตือน' : `ปิดเหตุ (${c.resolved_by ?? '-'})`,
      ]),
      styles: { font: 'Sarabun', fontSize: 9, cellPadding: 2 },
      headStyles: { fillColor: [220, 38, 38], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [254, 242, 242] },
      margin: { left: 14, right: 14 },
    });
    afterCodeY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  }

  const sigY = afterCodeY > 175 ? 175 : afterCodeY;

  doc.setFont('Sarabun', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(15, 44, 89);
  doc.text('ลงชื่อ ....................................................... ผู้จัดทำรายงาน', 195, sigY);
  doc.text('( ....................................................... )', 203, sigY + 6.5);
  doc.text('ตำแหน่ง .......................................................', 199, sigY + 13);

  const dateStamp = new Date().toISOString().slice(0, 10);
  doc.save(`SMART-Q-P_RayongPAO_${dateStamp}.pdf`);
}
