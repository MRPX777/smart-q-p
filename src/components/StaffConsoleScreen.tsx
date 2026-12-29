import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Building2,
  CheckCircle2,
  ClipboardList,
  Fingerprint,
  LogOut,
  Monitor,
  Plus,
  Siren,
  Volume2,
  X,
} from 'lucide-react';
import type { EmergencyCodeDefinition } from '../lib/emergencyCodes';
import { announceBilingualQueue, stopAllCodeCallAudioAndTimers } from '../lib/speech';
import { getStationNameTh } from '../lib/stations';
import {
  CLINIC_PREFIX_LABELS,
  formatThaiDateTime,
  formatWaitDuration,
  isYellowOverdue,
  TRIAGE_CONFIG,
  TRIAGE_ORDER,
} from '../lib/triage';
import type {
  ClinicPrefix,
  LiveTriageSummary,
  SqpCodeCallLog,
  SqpQueue,
  SqpQueueLog,
  SqpStation,
  StationCode,
  TriageLevel,
} from '../types/sqp';
import { CodeCallModal } from './CodeCallModal';
import { PasskeyEnrollModal } from './PasskeyEnrollModal';
import { ReportsModal } from './ReportsModal';
import { TriageBadge } from './TriageBadge';
import { TriagePopoverBar } from './TriagePopoverBar';

interface StaffConsoleScreenProps {
  staffUserId?: string | null;
  staffUsername: string;
  staffName: string;
  stationCode: StationCode;
  stations: SqpStation[];
  queues: SqpQueue[];
  waitingQueues: SqpQueue[];
  triageSummary: LiveTriageSummary;
  logs: SqpQueueLog[];
  codeCalls: SqpCodeCallLog[];
  activeCodeCall: SqpCodeCallLog | null;
  isOnline: boolean;
  onCallQueue: (queue: SqpQueue, skippedOverQueueNumber?: string) => void;
  onRecallQueue: (queue: SqpQueue) => void;
  onCompleteQueue: (queue: SqpQueue) => void;
  onTransferQueue: (queue: SqpQueue, targetRoomCode: StationCode) => void;
  onUpdateTriage: (queue: SqpQueue, newTriage: TriageLevel) => void;
  onIssueQueue: (prefix: ClinicPrefix, triage: TriageLevel, room: StationCode) => void;
  onTriggerCodeCall: (params: {
    code: EmergencyCodeDefinition;
    stationCode: StationCode;
    note?: string;
  }) => void;
  onResolveCodeCall: (id: string) => void;
  onChangeStation: (newStation: StationCode) => void;
  onOpenTvInNewTab: () => void;
  onLogout: () => void;
}

export const StaffConsoleScreen: React.FC<StaffConsoleScreenProps> = ({
  staffUserId,
  staffUsername,
  staffName,
  stationCode,
  stations,
  queues,
  waitingQueues,
  triageSummary,
  logs,
  codeCalls,
  activeCodeCall,
  isOnline,
  onCallQueue,
  onRecallQueue,
  onCompleteQueue,
  onTransferQueue,
  onUpdateTriage,
  onIssueQueue,
  onTriggerCodeCall,
  onResolveCodeCall,
  onChangeStation,
  onOpenTvInNewTab,
  onLogout,
}) => {
  const [now, setNow] = useState(() => new Date());
  const [skipModalState, setSkipModalState] = useState<{
    selected: SqpQueue;
    skipped: SqpQueue;
  } | null>(null);
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferTarget, setTransferTarget] = useState<StationCode>('EXAM_01');
  const [issueModalOpen, setIssueModalOpen] = useState(false);
  const [issuePrefix, setIssuePrefix] = useState<ClinicPrefix>('');
  const [issueTriage, setIssueTriage] = useState<TriageLevel>('GREEN');
  const [issueRoom, setIssueRoom] = useState<StationCode>('EXAM_01');
  const [reportsOpen, setReportsOpen] = useState(false);
  const [faceEnrollOpen, setFaceEnrollOpen] = useState(false);
  const [codeCallModalOpen, setCodeCallModalOpen] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const currentStation = stations.find((s) => s.station_code === stationCode);

  const stationWaitingQueues = useMemo(
    () =>
      waitingQueues.filter(
        (q) => q.assigned_room_code === stationCode || q.current_station_code === stationCode
      ),
    [waitingQueues, stationCode]
  );

  const currentServing = useMemo(() => {
    return (
      queues.find(
        (q) =>
          q.status === 'SERVING' &&
          (q.current_station_code === stationCode || q.assigned_room_code === stationCode)
      ) ?? null
    );
  }, [queues, stationCode]);

  const handleClickCall = (queue: SqpQueue) => {
    const topWaiting = stationWaitingQueues[0];
    if (topWaiting && topWaiting.id !== queue.id) {
      setSkipModalState({ selected: queue, skipped: topWaiting });
      return;
    }
    onCallQueue(queue);
  };

  const confirmSkipCall = () => {
    if (!skipModalState) return;
    onCallQueue(skipModalState.selected, skipModalState.skipped.queue_number);
    setSkipModalState(null);
  };

  const handleConfirmTransfer = () => {
    if (!currentServing) return;
    onTransferQueue(currentServing, transferTarget);
    setTransferModalOpen(false);
  };

  const handleConfirmIssue = (e: React.FormEvent) => {
    e.preventDefault();
    onIssueQueue(issuePrefix, issueTriage, issueRoom);
    setIssueModalOpen(false);
  };

  const nowMs = now.getTime();

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F2C59] overflow-x-hidden">
      {/* Top Dark Navy Accent Bar */}
      <div className="h-2.5 w-full bg-[#0F2C59]" />

      {/* Header */}
      <header className="bg-white border-b border-slate-200 px-3.5 sm:px-5 py-3 shadow-xs">
        <div className="max-w-[1600px] mx-auto flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 lg:gap-4">
          {/* Row 1 (Mobile/Tablet): Brand + Connection Status + Quick Icons */}
          <div className="flex items-center justify-between gap-2 w-full lg:w-auto">
            <div className="flex items-center gap-2.5 shrink-0 whitespace-nowrap">
              <img src="/images/logo.png" alt="SMART Q P" className="w-8 h-8 sm:w-9 sm:h-9 object-contain shrink-0" />
              <span className="font-heading text-lg sm:text-xl font-extrabold text-[#0F2C59] whitespace-nowrap">
                SMART Q P
              </span>
            </div>

            <div className="flex items-center gap-1.5 lg:hidden shrink-0">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F8FAFC] border border-slate-200 text-xs font-bold text-[#0F2C59] whitespace-nowrap">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    isOnline ? 'bg-[#16A34A]' : 'bg-slate-400'
                  }`}
                />
                <span>{isOnline ? 'ออนไลน์' : 'ออฟไลน์'}</span>
              </span>
              <button
                type="button"
                onClick={() => setFaceEnrollOpen(true)}
                className="p-2 rounded-lg border border-[#0F2C59] bg-white hover:bg-slate-50 text-[#0F2C59] cursor-pointer"
                title="ผูก Face ID / Passkey"
              >
                <Fingerprint className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="p-2 rounded-lg border border-slate-300 hover:bg-slate-100 text-[#0F2C59] cursor-pointer"
                title="ออกจากระบบ"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Row 2: Full-width Department Title & Station Dropdown on mobile; inline on lg */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2.5 w-full lg:w-auto lg:flex-1 lg:border-l lg:border-slate-300 lg:pl-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-heading text-sm sm:text-base font-bold text-[#0F2C59] whitespace-nowrap">
                {currentStation?.department_th ?? 'แผนกผู้ป่วยนอก'} /{' '}
                {currentStation?.department_en ?? 'OPD'}
              </span>
              <span className="hidden lg:inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 whitespace-nowrap">
                <span
                  className={`w-2 h-2 rounded-full ${
                    isOnline ? 'bg-[#16A34A]' : 'bg-slate-400'
                  }`}
                />
                <span>{isOnline ? 'ออนไลน์ (Online)' : 'ออฟไลน์ (Offline)'}</span>
              </span>
            </div>

            <select
              value={stationCode}
              onChange={(e) => onChangeStation(e.target.value as StationCode)}
              aria-label="สลับจุดบริการ"
              className="w-full sm:w-auto rounded-lg border border-[#0F2C59]/40 bg-[#F8FAFC] px-2.5 py-1.5 text-sm font-bold text-[#0F2C59] focus:border-[#0F2C59] focus:outline-none cursor-pointer"
            >
              {stations
                .filter((s) => s.is_staff_eligible)
                .map((s) => (
                  <option key={s.station_code} value={s.station_code}>
                    {s.name_th}
                  </option>
                ))}
            </select>
          </div>

          {/* Row 3: Uniform Action Toolbar */}
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
            <button
              type="button"
              onClick={() => setReportsOpen(true)}
              className="h-10 inline-flex items-center justify-center gap-1.5 px-3 rounded-xl border-2 border-[#0F2C59] bg-white hover:bg-slate-50 text-[#0F2C59] font-bold text-xs sm:text-sm whitespace-nowrap cursor-pointer"
            >
              <ClipboardList className="w-4 h-4 shrink-0" />
              <span>ตารางคิว / รายงาน</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const testStation = stationCode === 'TRIAGE_GATE' ? 'EXAM_01' : stationCode;
                const testQueue = currentServing?.queue_number ?? '042';
                announceBilingualQueue(testQueue, testStation);
              }}
              className="h-10 inline-flex items-center justify-center gap-1.5 px-3 rounded-xl border border-[#0F2C59] bg-white hover:bg-slate-50 text-[#0F2C59] font-bold text-xs sm:text-sm whitespace-nowrap cursor-pointer"
              title="ทดสอบเสียงประกาศ (ไทย-อังกฤษ)"
            >
              <Volume2 className="w-4 h-4 shrink-0" />
              <span>ทดสอบเสียง</span>
            </button>

            <button
              type="button"
              onClick={() => setCodeCallModalOpen(true)}
              className="h-10 inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white border-2 border-[#991B1B] font-bold text-xs sm:text-sm whitespace-nowrap shadow-sm cursor-pointer"
            >
              <Siren className="w-4 h-4 shrink-0" />
              <span>CODE CALL</span>
            </button>

            <button
              type="button"
              onClick={() => setIssueModalOpen(true)}
              className="h-10 inline-flex items-center justify-center gap-1.5 px-3 rounded-xl border border-[#0F2C59] bg-white hover:bg-slate-50 text-[#0F2C59] font-bold text-xs sm:text-sm whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>+ ออกบัตรคิว</span>
            </button>

            <button
              type="button"
              onClick={onOpenTvInNewTab}
              className="hidden sm:inline-flex h-10 items-center justify-center gap-1.5 px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0F2C59] font-bold text-xs sm:text-sm whitespace-nowrap cursor-pointer"
              title="เปิดจอทีวีในแท็บใหม่"
            >
              <Monitor className="w-4 h-4 shrink-0" />
              <span className="hidden md:inline">จอทีวี</span>
            </button>

            <button
              type="button"
              onClick={() => setFaceEnrollOpen(true)}
              className="hidden lg:inline-flex h-10 items-center justify-center gap-1.5 px-3 rounded-xl border border-[#0F2C59] bg-white hover:bg-slate-50 text-[#0F2C59] font-bold text-xs whitespace-nowrap cursor-pointer"
              title="ผูก Face ID / Passkey สำหรับเข้าสู่ระบบ"
            >
              <Fingerprint className="w-4 h-4 shrink-0" />
              <span>ผูก Face ID / Passkey</span>
            </button>

            <div className="hidden lg:block text-right pl-2 border-l border-slate-200 whitespace-nowrap">
              <div className="text-sm font-bold text-[#0F2C59]">{staffName}</div>
              <div className="text-xs text-slate-600">{formatThaiDateTime(now)}</div>
            </div>

            <button
              type="button"
              onClick={onLogout}
              className="hidden lg:inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 hover:bg-slate-100 text-[#0F2C59] cursor-pointer"
              title="ออกจากระบบ"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Active Code Call Emergency Banner */}
      {activeCodeCall && (
        <div
          className="text-white px-5 py-3 shadow-md transition-none"
          style={{ backgroundColor: activeCodeCall.badge_color || '#DC2626' }}
        >
          <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <Siren className="w-6 h-6 shrink-0 animate-pulse" />
              <span className="font-heading text-lg font-extrabold tracking-wide bg-black/25 px-3 py-0.5 rounded-lg">
                {activeCodeCall.code_type || 'CODE CALL'}
              </span>
              <span className="font-bold text-base">
                {activeCodeCall.code_title_th} ({activeCodeCall.code_title_en})
              </span>
              <span className="text-sm font-semibold bg-white/20 px-2.5 py-0.5 rounded-md">
                จุดเกิดเหตุ: {activeCodeCall.station_name_th}
              </span>
              {activeCodeCall.note && (
                <span className="text-sm font-medium text-white/90">
                  • {activeCodeCall.note}
                </span>
              )}
              <span className="font-heading font-bold text-sm bg-black/25 px-2.5 py-0.5 rounded-md tabular-nums">
                เวลาผ่านไป: {formatWaitDuration(activeCodeCall.triggered_at, nowMs)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                stopAllCodeCallAudioAndTimers();
                onResolveCodeCall(activeCodeCall.id);
              }}
              className="px-4 py-2 rounded-xl bg-white text-[#0F2C59] hover:bg-slate-100 font-heading font-extrabold text-sm shadow-sm cursor-pointer"
            >
              สิ้นสุด Code Call / STAND DOWN
            </button>
          </div>
        </div>
      )}

      {/* Main Split Two-Column Classic */}
      <main className="flex-1 p-5 md:p-6 max-w-[1600px] w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Currently Serving */}
        <section className="lg:col-span-5 bg-white rounded-2xl border-2 border-[#0F2C59] shadow-md overflow-hidden flex flex-col">
          <div className="bg-[#0F2C59] text-white px-6 py-3.5 text-center">
            <h2 className="font-heading text-lg font-bold tracking-wide">
              กำลังให้บริการ / CURRENTLY SERVING
            </h2>
          </div>

          <div className="p-6 flex-1 flex flex-col items-center justify-between gap-5">
            {currentServing ? (
              <>
                <div className="text-center space-y-2.5 pt-2">
                  <div className="font-heading text-7xl md:text-8xl font-extrabold staff-queue-number leading-none">
                    {currentServing.queue_number}
                  </div>
                  <div>
                    <TriageBadge level={currentServing.triage_level} size="lg" />
                  </div>
                  <div className="text-xs font-semibold text-slate-500">
                    ปลายทาง: {getStationNameTh(currentServing.assigned_room_code)}
                  </div>
                </div>

                {/* Quick Triage Tagging Selector */}
                <div className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3.5 py-2.5 flex flex-wrap items-center justify-center gap-2">
                  <span className="text-xs font-bold text-[#0F2C59] mr-1">
                    ระดับความรุนแรง (Triage):
                  </span>
                  {TRIAGE_ORDER.map((lvl) => {
                    const meta = TRIAGE_CONFIG[lvl];
                    const active = currentServing.triage_level === lvl;
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => onUpdateTriage(currentServing, lvl)}
                        className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
                          meta.badgeClass
                        } ${active ? 'ring-2 ring-offset-1 ring-[#0F2C59] scale-105' : 'opacity-75 hover:opacity-100'}`}
                      >
                        {meta.shortTh}
                      </button>
                    );
                  })}
                </div>

                {/* 3 Vertical Action Buttons */}
                <div className="w-full space-y-3">
                  <button
                    type="button"
                    onClick={() => onRecallQueue(currentServing)}
                    className="w-full py-3.5 rounded-xl border-2 border-[#0F2C59] bg-white hover:bg-slate-50 text-[#0F2C59] font-heading font-bold text-base flex items-center justify-center gap-2.5 cursor-pointer"
                  >
                    <Volume2 className="w-5 h-5" />
                    <span>เรียกซ้ำ / Recall</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onCompleteQueue(currentServing)}
                    className="w-full py-3.5 rounded-xl bg-[#0F2C59] hover:bg-[#102A43] text-white font-heading font-bold text-base flex items-center justify-center gap-2.5 shadow-sm cursor-pointer"
                  >
                    <CheckCircle2 className="w-5 h-5" />
                    <span>เสร็จสิ้น / Complete</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setTransferTarget('EXAM_01');
                      setTransferModalOpen(true);
                    }}
                    className="w-full py-3.5 rounded-xl border-2 border-[#0F2C59] bg-white hover:bg-slate-50 text-[#0F2C59] font-heading font-bold text-base flex items-center justify-center gap-2.5 cursor-pointer"
                  >
                    <ArrowRightLeft className="w-5 h-5" />
                    <span>ส่งต่อแผนก / Transfer</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-12 text-slate-500">
                <p className="text-lg font-bold text-[#0F2C59] mb-1">
                  ยังไม่มีคิวที่กำลังให้บริการ
                </p>
                <p className="text-sm">กรุณากดปุ่ม &quot;เรียกบริการ / Call&quot; จากรายการด้านขวา</p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setIssueModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0F2C59] font-bold text-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>ออกบัตรคิวใหม่</span>
            </button>
          </div>
        </section>

        {/* Right Column: Waiting Queue List */}
        <section className="lg:col-span-7 bg-white rounded-2xl border-2 border-[#0F2C59] shadow-md overflow-hidden flex flex-col">
          <div className="bg-[#0F2C59] text-white px-6 py-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-heading text-lg font-bold tracking-wide">
                รายการคิวรอรับบริการ / WAITING QUEUE
              </h2>
              <span className="text-xs font-bold bg-white text-[#0F2C59] px-3 py-1 rounded-full">
                เฉพาะจุด: {getStationNameTh(stationCode)} ({stationWaitingQueues.length} คน)
              </span>
            </div>
            <span className="text-xs font-semibold bg-white/15 px-3 py-1 rounded-full">
              เรียงตาม สพฉ. (แดง → เหลือง → เขียว → ขาว)
            </span>
          </div>

          <div className="p-5 flex-1 overflow-y-auto space-y-3 max-h-[600px]">
            {stationWaitingQueues.length === 0 ? (
              <div className="py-16 text-center text-slate-500 font-medium">
                ไม่มีผู้ป่วยรอรับบริการที่ {getStationNameTh(stationCode)} ในขณะนี้
              </div>
            ) : (
              stationWaitingQueues.map((q) => {
                const meta = TRIAGE_CONFIG[q.triage_level];
                const overdue = isYellowOverdue(q, nowMs);
                return (
                  <div
                    key={q.id}
                    className={`relative rounded-xl border bg-white shadow-xs overflow-hidden flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 pr-3 sm:pr-4 pl-5 py-3.5 ${
                      overdue ? 'border-[#DC2626] ring-1 ring-[#DC2626]/30' : 'border-slate-300'
                    }`}
                  >
                    {/* Left vertical Triage color bar */}
                    <div className={`absolute left-0 top-0 bottom-0 w-2 ${meta.barClass}`} />

                    <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                      <span className="font-heading text-2xl font-extrabold text-[#0F2C59] min-w-[68px]">
                        {q.queue_number}
                      </span>
                      <TriageBadge level={q.triage_level} size="sm" />
                      <span className="text-xs font-semibold bg-slate-100 border border-slate-300 text-[#0F2C59] px-2.5 py-1 rounded-md">
                        {getStationNameTh(q.assigned_room_code)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 sm:gap-4">
                      <div className="text-left sm:text-right">
                        <div
                          className={`font-heading text-lg font-bold tabular-nums flex items-center justify-end gap-1 ${
                            overdue ? 'text-[#DC2626]' : 'text-[#0F2C59]'
                          }`}
                        >
                          {overdue && <AlertTriangle className="w-4 h-4" />}
                          <span>{formatWaitDuration(q.created_at, nowMs)}</span>
                        </div>
                        {overdue && (
                          <div className="text-[11px] font-bold text-[#DC2626]">
                            เกินกำหนด 15 นาที
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleClickCall(q)}
                        className="px-4 py-2.5 rounded-xl bg-[#0F2C59] hover:bg-[#102A43] text-white font-bold text-sm whitespace-nowrap cursor-pointer"
                      >
                        เรียกบริการ / Call
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </main>

      {/* Bottom Status Bar with Interactive Triage Breakdown Popover */}
      <TriagePopoverBar
        waitingQueues={waitingQueues}
        triageSummary={triageSummary}
        rightText={getStationNameTh(stationCode)}
        rightIcon={<Building2 className="w-4 h-4 text-[#0F2C59]" />}
        nowMs={nowMs}
        interactive
      />

      {/* Skip Queue Confirmation Modal */}
      {skipModalState && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl border-2 border-[#0F2C59] shadow-2xl overflow-hidden">
            <div className="bg-[#0F2C59] text-white px-6 py-3.5 flex items-center justify-between">
              <h3 className="font-heading text-lg font-bold">
                ยืนยันการเรียกข้ามคิว / SKIP QUEUE CONFIRMATION
              </h3>
              <button
                type="button"
                onClick={() => setSkipModalState(null)}
                className="p-1 rounded hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm font-semibold text-[#0F2C59]">
                ท่านกำลังเรียกคิวที่ข้ามคิวลำดับก่อนหน้าหรือความรุนแรงสูงกว่า ต้องการบันทึกการข้ามคิวหรือไม่?
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-300 p-3.5 bg-[#F8FAFC] text-center space-y-1.5">
                  <div className="text-xs font-bold text-slate-500">คิวที่ถูกข้าม (ลำดับก่อนหน้า)</div>
                  <div className="font-heading text-3xl font-extrabold text-[#0F2C59]">
                    {skipModalState.skipped.queue_number}
                  </div>
                  <TriageBadge level={skipModalState.skipped.triage_level} size="sm" />
                </div>

                <div className="rounded-xl border-2 border-[#0F2C59] p-3.5 bg-white text-center space-y-1.5">
                  <div className="text-xs font-bold text-[#0F2C59]">คิวที่เลือกเรียก</div>
                  <div className="font-heading text-3xl font-extrabold text-[#0F2C59]">
                    {skipModalState.selected.queue_number}
                  </div>
                  <TriageBadge level={skipModalState.selected.triage_level} size="sm" />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSkipModalState(null)}
                  className="px-5 py-2.5 rounded-xl border-2 border-[#0F2C59] bg-white hover:bg-slate-50 text-[#0F2C59] font-bold text-sm cursor-pointer"
                >
                  ไม่ใช่ / NO
                </button>
                <button
                  type="button"
                  onClick={confirmSkipCall}
                  className="px-5 py-2.5 rounded-xl bg-[#0F2C59] hover:bg-[#102A43] text-white font-bold text-sm cursor-pointer"
                >
                  ใช่ / YES (ข้ามคิว)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Transfer Modal */}
      {transferModalOpen && currentServing && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl border-2 border-[#0F2C59] shadow-2xl overflow-hidden">
            <div className="bg-[#0F2C59] text-white px-6 py-3.5 flex items-center justify-between">
              <h3 className="font-heading text-lg font-bold">
                ส่งต่อแผนก / TRANSFER QUEUE ({currentServing.queue_number})
              </h3>
              <button
                type="button"
                onClick={() => setTransferModalOpen(false)}
                className="p-1 rounded hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-bold text-[#0F2C59] mb-1.5">
                  เลือกห้องตรวจ / จุดบริการปลายทาง
                </label>
                <select
                  value={transferTarget}
                  onChange={(e) => setTransferTarget(e.target.value as StationCode)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold text-[#0F2C59]"
                >
                  {stations
                    .filter((s) => s.is_transfer_eligible)
                    .map((s) => (
                      <option key={s.station_code} value={s.station_code}>
                        {s.name_th}{s.name_en ? ` (${s.name_en})` : ''}
                      </option>
                    ))}
                </select>
              </div>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setTransferModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-sm cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={handleConfirmTransfer}
                  className="px-5 py-2 rounded-xl bg-[#0F2C59] text-white font-bold text-sm cursor-pointer"
                >
                  ยืนยันส่งต่อ
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Issue New Queue Modal */}
      {issueModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl border-2 border-[#0F2C59] shadow-2xl overflow-hidden">
            <div className="bg-[#0F2C59] text-white px-6 py-3.5 flex items-center justify-between">
              <h3 className="font-heading text-lg font-bold">ออกบัตรคิวใหม่ / ISSUE QUEUE</h3>
              <button
                type="button"
                onClick={() => setIssueModalOpen(false)}
                className="p-1 rounded hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmIssue} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-bold text-[#0F2C59] mb-1.5">
                  ประเภทคลินิก (Prefix)
                </label>
                <select
                  value={issuePrefix}
                  onChange={(e) => setIssuePrefix(e.target.value as ClinicPrefix)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold text-[#0F2C59]"
                >
                  {(['', 'E', 'A', 'T', 'N'] as ClinicPrefix[]).map((p) => (
                    <option key={p || 'opd'} value={p}>
                      {p ? `${p} — ` : 'ตัวเลข — '}
                      {CLINIC_PREFIX_LABELS[p].th}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-bold text-[#0F2C59] mb-1.5">
                  ระดับความรุนแรง (สพฉ.)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {TRIAGE_ORDER.map((lvl) => {
                    const meta = TRIAGE_CONFIG[lvl];
                    const selected = issueTriage === lvl;
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setIssueTriage(lvl)}
                        className={`min-h-[52px] flex flex-col items-center justify-center text-center leading-tight py-2 px-2.5 rounded-xl text-xs font-bold cursor-pointer ${
                          meta.badgeClass
                        } ${selected ? 'ring-2 ring-offset-1 ring-[#0F2C59]' : 'opacity-80 hover:opacity-100'}`}
                      >
                        <span>{meta.labelTh}</span>
                        <span className="text-[10px] font-bold opacity-95">{meta.labelEn}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-[#0F2C59] mb-1.5">
                  ห้องตรวจ / จุดบริการที่มอบหมาย
                </label>
                <select
                  value={issueRoom}
                  onChange={(e) => setIssueRoom(e.target.value as StationCode)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold text-[#0F2C59]"
                >
                  {stations
                    .filter((s) => s.is_transfer_eligible)
                    .map((s) => (
                      <option key={s.station_code} value={s.station_code}>
                        {s.name_th}{s.name_en ? ` (${s.name_en})` : ''}
                      </option>
                    ))}
                </select>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIssueModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-sm cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#0F2C59] text-white font-bold text-sm cursor-pointer"
                >
                  + ออกบัตรคิว
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* In-App Live Table & Export Modal */}
      <ReportsModal
        isOpen={reportsOpen}
        onClose={() => setReportsOpen(false)}
        queues={queues}
        logs={logs}
        codeCalls={codeCalls}
        stations={stations}
      />

      {/* Passkey / Face ID Registration Modal */}
      <PasskeyEnrollModal
        isOpen={faceEnrollOpen}
        onClose={() => setFaceEnrollOpen(false)}
        userId={staffUserId}
        username={staffUsername}
        fullName={staffName}
      />

      {/* Hospital Emergency Code Call Modal */}
      <CodeCallModal
        isOpen={codeCallModalOpen}
        onClose={() => setCodeCallModalOpen(false)}
        stations={stations}
        defaultStationCode={stationCode}
        onTriggerCode={onTriggerCodeCall}
      />
    </div>
  );
};
