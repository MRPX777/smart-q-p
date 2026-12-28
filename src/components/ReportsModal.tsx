import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Search, X } from 'lucide-react';
import { exportQueuesToExcel, exportQueuesToPdf } from '../lib/exportReports';
import { getStationNameTh } from '../lib/stations';
import { CLINIC_PREFIX_LABELS, getWaitMinutes, TRIAGE_CONFIG } from '../lib/triage';
import type { SqpCodeCallLog, SqpQueue, SqpQueueLog, SqpStation, StationCode, TriageLevel } from '../types/sqp';
import { TriageBadge } from './TriageBadge';

interface ReportsModalProps {
  isOpen: boolean;
  onClose: () => void;
  queues: SqpQueue[];
  logs: SqpQueueLog[];
  codeCalls: SqpCodeCallLog[];
  stations: SqpStation[];
}

export const ReportsModal: React.FC<ReportsModalProps> = ({
  isOpen,
  onClose,
  queues,
  logs,
  codeCalls,
  stations,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [roomFilter, setRoomFilter] = useState<StationCode | 'ALL'>('ALL');
  const [triageFilter, setTriageFilter] = useState<TriageLevel | 'ALL'>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [exportingPdf, setExportingPdf] = useState(false);

  const filteredQueues = useMemo(() => {
    return queues.filter((q) => {
      if (roomFilter !== 'ALL' && q.assigned_room_code !== roomFilter) return false;
      if (triageFilter !== 'ALL' && q.triage_level !== triageFilter) return false;
      if (dateFrom) {
        const qDate = q.created_at.slice(0, 10);
        if (qDate < dateFrom) return false;
      }
      if (dateTo) {
        const qDate = q.created_at.slice(0, 10);
        if (qDate > dateTo) return false;
      }
      if (searchTerm.trim()) {
        const term = searchTerm.trim().toLowerCase();
        const matchNum = q.queue_number.toLowerCase().includes(term);
        const matchRoom = getStationNameTh(q.assigned_room_code).toLowerCase().includes(term);
        const matchClinic = CLINIC_PREFIX_LABELS[q.clinic_prefix].th.toLowerCase().includes(term);
        if (!matchNum && !matchRoom && !matchClinic) return false;
      }
      return true;
    });
  }, [queues, roomFilter, triageFilter, dateFrom, dateTo, searchTerm]);

  if (!isOpen) return null;

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      await exportQueuesToPdf(filteredQueues, codeCalls);
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white w-[95vw] max-w-4xl max-h-[90dvh] rounded-2xl border-2 border-[#0F2C59] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-[#0F2C59] text-white px-4 sm:px-6 py-3.5 flex items-center justify-between shrink-0">
          <div className="min-w-0 pr-2">
            <h2 className="font-heading text-base sm:text-xl font-bold truncate">
              ตารางคิวและรายงาน / LIVE QUEUE TABLE & REPORTS
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-200 truncate">
              โรงพยาบาลองค์การบริหารส่วนจังหวัดระยอง • ข้อมูลสดจากระบบ SMART Q P
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/15 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5 sm:w-6 sm:h-6" />
          </button>
        </div>

        {/* Filter & Export Controls */}
        <div className="p-3 sm:p-4 bg-[#F8FAFC] border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 shrink-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="ค้นหาเลขคิว / คลินิก..."
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 bg-white text-[#0F2C59] focus:border-[#0F2C59] focus:outline-none"
              />
            </div>

            <select
              value={roomFilter}
              onChange={(e) => setRoomFilter(e.target.value as StationCode | 'ALL')}
              className="w-full lg:w-auto px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 bg-white text-[#0F2C59] font-medium"
            >
              <option value="ALL">ทุกห้องตรวจ / จุดบริการ</option>
              {stations
                .filter((s) => s.is_staff_eligible)
                .map((s) => (
                  <option key={s.station_code} value={s.station_code}>
                    {s.name_th}
                  </option>
                ))}
            </select>

            <select
              value={triageFilter}
              onChange={(e) => setTriageFilter(e.target.value as TriageLevel | 'ALL')}
              className="w-full lg:w-auto px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 bg-white text-[#0F2C59] font-medium"
            >
              <option value="ALL">ทุกระดับความรุนแรง (สพฉ.)</option>
              {(['RED', 'YELLOW', 'GREEN', 'WHITE'] as TriageLevel[]).map((lvl) => (
                <option key={lvl} value={lvl}>
                  {TRIAGE_CONFIG[lvl].labelTh} ({TRIAGE_CONFIG[lvl].labelEn})
                </option>
              ))}
            </select>

            <div className="grid grid-cols-2 lg:flex items-center gap-2">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="w-full lg:w-auto px-2 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 bg-white text-[#0F2C59]"
                title="ตั้งแต่วันที่"
              />
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="w-full lg:w-auto px-2 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 bg-white text-[#0F2C59]"
                title="ถึงวันที่"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => exportQueuesToExcel(filteredQueues, logs, codeCalls)}
              className="h-10 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg border-2 border-[#0F2C59] bg-white hover:bg-slate-50 text-[#0F2C59] font-bold text-xs sm:text-sm whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>Export Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={exportingPdf}
              className="h-10 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg bg-[#0F2C59] hover:bg-[#102A43] text-white font-bold text-xs sm:text-sm whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span>{exportingPdf ? 'กำลังสร้าง PDF...' : 'Export PDF (.pdf)'}</span>
            </button>
          </div>
        </div>

        {/* Live Table */}
        <div className="flex-1 overflow-auto p-3 sm:p-4">
          <table className="w-full min-w-[820px] text-left border-collapse text-sm">
            <thead>
              <tr className="bg-[#0F2C59] text-white">
                <th className="w-[72px] py-2.5 px-3 rounded-tl-lg font-bold whitespace-nowrap">เลขคิว</th>
                <th className="w-auto min-w-[165px] py-2.5 px-3 font-bold whitespace-nowrap">คลินิก</th>
                <th className="w-[115px] sm:w-[150px] py-2.5 px-3 font-bold whitespace-nowrap">ระดับความรุนแรง (สพฉ.)</th>
                <th className="py-2.5 px-3 font-bold whitespace-nowrap">สถานะ</th>
                <th className="py-2.5 px-3 font-bold whitespace-nowrap">ห้องตรวจ / จุดบริการ</th>
                <th className="py-2.5 px-3 font-bold whitespace-nowrap">เวลาออกคิว</th>
                <th className="py-2.5 px-3 font-bold whitespace-nowrap">เวลาเรียก</th>
                <th className="py-2.5 px-3 font-bold whitespace-nowrap">เวลาเสร็จสิ้น</th>
                <th className="py-2.5 px-3 font-bold whitespace-nowrap">เวลารอ</th>
                <th className="py-2.5 px-3 rounded-tr-lg font-bold whitespace-nowrap">ระยะเวลาตรวจ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredQueues.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-slate-500 font-medium">
                    ไม่พบข้อมูลคิวตามเงื่อนไขที่เลือก
                  </td>
                </tr>
              ) : (
                filteredQueues.map((q) => {
                  const fmtHM = (iso?: string | null) =>
                    iso
                      ? `${new Intl.DateTimeFormat('en-GB', {
                          timeZone: 'Asia/Bangkok',
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: false,
                        }).format(new Date(iso))} น.`
                      : '-';
                  const waitMins =
                    typeof q.wait_time_sec === 'number'
                      ? Math.round(q.wait_time_sec / 60)
                      : q.called_at
                      ? Math.max(
                          0,
                          Math.round(
                            (new Date(q.called_at).getTime() -
                              new Date(q.created_at).getTime()) /
                              60000
                          )
                        )
                      : getWaitMinutes(q.created_at);
                  const serviceMins =
                    q.status !== 'COMPLETED'
                      ? '-'
                      : typeof q.service_time_sec === 'number'
                      ? `${Math.round(q.service_time_sec / 60)} นาที`
                      : q.called_at && q.completed_at
                      ? `${Math.max(
                          0,
                          Math.round(
                            (new Date(q.completed_at).getTime() -
                              new Date(q.called_at).getTime()) /
                              60000
                          )
                        )} นาที`
                      : '-';

                  return (
                    <tr key={q.id} className="hover:bg-slate-50">
                      <td className="w-[72px] py-2.5 px-3 font-heading font-extrabold text-base text-[#0F2C59] whitespace-nowrap">
                        {q.queue_number}
                      </td>
                      <td className="w-auto min-w-[165px] py-2.5 px-3 text-slate-700">
                        {CLINIC_PREFIX_LABELS[q.clinic_prefix].th}
                      </td>
                      <td className="w-[115px] sm:w-[150px] py-2.5 px-3 whitespace-nowrap">
                        <TriageBadge level={q.triage_level} size="sm" />
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-[#0F2C59] whitespace-nowrap">{q.status}</td>
                      <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                        {getStationNameTh(q.assigned_room_code)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                        {fmtHM(q.created_at)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                        {q.status === 'WAITING' && !q.called_at ? '-' : fmtHM(q.called_at)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                        {q.status !== 'COMPLETED' && !q.completed_at ? '-' : fmtHM(q.completed_at)}
                      </td>
                      <td className="py-2.5 px-3 font-semibold whitespace-nowrap">
                        {waitMins} นาที
                      </td>
                      <td className="py-2.5 px-3 font-semibold whitespace-nowrap">
                        {serviceMins}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
