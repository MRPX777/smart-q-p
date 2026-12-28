import React, { useMemo, useState } from 'react';
import { AlertTriangle, Building2, Clock, Monitor, Pin, X } from 'lucide-react';
import { getStationNameTh, getTvZoneForStation, getTvZoneShortLabel, TV_ZONES } from '../lib/stations';
import {
  getWaitMinutes,
  isYellowOverdue,
  TRIAGE_CONFIG,
  TRIAGE_ORDER,
} from '../lib/triage';
import type { LiveTriageSummary, SqpQueue, TriageLevel } from '../types/sqp';

interface TriagePopoverBarProps {
  waitingQueues: SqpQueue[];
  triageSummary: LiveTriageSummary;
  rightText: string;
  rightIcon?: React.ReactNode;
  nowMs: number;
  interactive?: boolean;
}

export const TriagePopoverBar: React.FC<TriagePopoverBarProps> = ({
  waitingQueues,
  triageSummary,
  rightText,
  rightIcon,
  nowMs,
  interactive = true,
}) => {
  const [hoveredLevel, setHoveredLevel] = useState<TriageLevel | null>(null);
  const [pinnedLevel, setPinnedLevel] = useState<TriageLevel | null>(null);

  const activeLevel = pinnedLevel ?? hoveredLevel;

  const activeQueues = useMemo(() => {
    if (!activeLevel) return [];
    return waitingQueues.filter((q) => q.triage_level === activeLevel);
  }, [waitingQueues, activeLevel]);

  const breakdownByZone = useMemo(() => {
    const counts = new Map<string, number>();
    for (const z of TV_ZONES) {
      counts.set(z.zone_code, 0);
    }
    for (const q of activeQueues) {
      const zone = getTvZoneForStation(q.assigned_room_code || q.current_station_code);
      if (zone) {
        counts.set(zone, (counts.get(zone) ?? 0) + 1);
      }
    }
    return TV_ZONES.map((z) => ({
      label: getTvZoneShortLabel(z.zone_code),
      count: counts.get(z.zone_code) ?? 0,
    })).filter((item) => item.count > 0);
  }, [activeQueues]);

  const breakdownBySubStation = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of activeQueues) {
      const stationLabel = getStationNameTh(q.assigned_room_code || q.current_station_code);
      map.set(stationLabel, (map.get(stationLabel) ?? 0) + 1);
    }
    return Array.from(map.entries());
  }, [activeQueues]);

  const closeAllPopovers = () => {
    setPinnedLevel(null);
    setHoveredLevel(null);
  };

  const renderBreakdownBody = (count: number) => (
    <div className="p-3.5 max-h-72 sm:max-h-80 overflow-y-auto space-y-3 text-[#0F2C59]">
      {count === 0 ? (
        <p className="text-center py-4 text-slate-500 font-medium">
          ไม่มีผู้ป่วยรอคิวในระดับนี้
        </p>
      ) : (
        <>
          {/* 1. Breakdown by 3 TV Zones */}
          {breakdownByZone.length > 0 && (
            <div>
              <div className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5 flex items-center gap-1">
                <Monitor className="w-3.5 h-3.5" />
                <span>แยกตามจอทีวี (3 โซน)</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {breakdownByZone.map((z) => (
                  <span
                    key={z.label}
                    className="text-xs font-bold bg-[#0F2C59] text-white px-2.5 py-1 rounded-md"
                  >
                    {z.label}: {z.count} คน
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* 2. Breakdown by 8 Sub-Stations */}
          <div>
            <div className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5 flex items-center gap-1">
              <Building2 className="w-3.5 h-3.5" />
              <span>แยกตามจุดบริการ (8 ห้อง/จุด)</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {breakdownBySubStation.map(([loc, cnt]) => (
                <span
                  key={loc}
                  className="text-xs font-semibold bg-slate-100 border border-slate-300 text-[#0F2C59] px-2.5 py-1 rounded-md"
                >
                  {loc}: {cnt} คน
                </span>
              ))}
            </div>
          </div>

          {/* 3. Active Queue List */}
          <div className="border-t border-slate-200 pt-2.5">
            <div className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              <span>รายการคิวที่รออยู่</span>
            </div>
            <div className="space-y-1.5">
              {activeQueues.map((q) => {
                const mins = getWaitMinutes(q.created_at, nowMs);
                const overdue = isYellowOverdue(q, nowMs);
                return (
                  <div
                    key={q.id}
                    className="flex items-center justify-between text-xs bg-[#F8FAFC] border border-slate-200 rounded-lg px-2.5 py-1.5"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-heading font-extrabold text-sm text-[#0F2C59] shrink-0">
                        {q.queue_number}
                      </span>
                      <span className="text-slate-600 truncate">
                        {getStationNameTh(q.assigned_room_code)}
                      </span>
                    </div>
                    <span
                      className={`font-bold flex items-center gap-1 shrink-0 ${
                        overdue ? 'text-[#DC2626]' : 'text-[#0F2C59]'
                      }`}
                    >
                      {overdue && <AlertTriangle className="w-3.5 h-3.5" />}
                      {mins} นาที
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );

  const activeMeta = activeLevel ? TRIAGE_CONFIG[activeLevel] : null;
  const activeCount = activeLevel ? triageSummary[activeLevel] : 0;

  return (
    <footer className="relative bg-white border-t-2 border-[#0F2C59] px-3 sm:px-5 py-2.5 text-sm select-none">
      <div className="max-w-[1600px] mx-auto flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 lg:gap-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:flex lg:flex-wrap lg:items-center gap-1.5 sm:gap-2 lg:gap-4 w-full lg:w-auto">
          {TRIAGE_ORDER.map((level) => {
            const meta = TRIAGE_CONFIG[level];
            const count = triageSummary[level];
            const isOpen = activeLevel === level;
            const isPinned = pinnedLevel === level;

            return (
              <div
                key={level}
                className="relative"
                onMouseEnter={() => interactive && setHoveredLevel(level)}
                onMouseLeave={() =>
                  interactive && setHoveredLevel((prev) => (prev === level ? null : prev))
                }
              >
                <button
                  type="button"
                  onClick={() => {
                    if (!interactive) return;
                    setPinnedLevel((prev) => (prev === level ? null : level));
                  }}
                  className={`w-full lg:w-auto flex items-center justify-between lg:justify-start gap-1.5 sm:gap-2 px-2.5 py-1.5 lg:py-1 rounded-lg border border-slate-200 lg:border-transparent transition-colors text-xs sm:text-sm ${
                    interactive ? 'cursor-pointer hover:bg-slate-100' : 'cursor-default'
                  } ${isOpen ? 'bg-slate-100 ring-1 ring-[#0F2C59]/30' : 'bg-[#F8FAFC] lg:bg-transparent'}`}
                >
                  <span className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                    <span className={`w-3 h-3 sm:w-3.5 sm:h-3.5 rounded-full inline-block shrink-0 ${meta.dotClass}`} />
                    <span className="font-semibold text-[#0F2C59] whitespace-nowrap truncate">
                      {meta.labelTh}: <span className="font-bold">{count} คน</span>
                    </span>
                  </span>
                  {isPinned && <Pin className="w-3 h-3 text-[#0F2C59] shrink-0" />}
                </button>

                {/* Desktop Floating Popover (>= 1024px) */}
                {interactive && isOpen && (
                  <div
                    className="hidden lg:block absolute bottom-full left-0 mb-3 w-[400px] max-w-[90vw] bg-white rounded-xl border-2 border-[#0F2C59] shadow-2xl z-50 overflow-hidden"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div
                      className={`px-4 py-2.5 flex items-center justify-between font-bold ${meta.popoverHeaderClass}`}
                    >
                      <span>
                        {meta.labelTh} / {meta.labelEn} ({count} คน)
                      </span>
                      {isPinned && (
                        <button
                          type="button"
                          onClick={closeAllPopovers}
                          className="p-0.5 rounded hover:bg-black/10 cursor-pointer"
                          title="ปิดหน้าต่าง"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    {renderBreakdownBody(count)}
                  </div>
                )}
              </div>
            );
          })}

          <div className="hidden lg:block h-4 w-px bg-slate-300" />

          <div className="col-span-2 sm:col-span-1 flex items-center justify-between lg:justify-start px-2.5 py-1 lg:p-0 rounded-lg bg-slate-100 lg:bg-transparent">
            <span className="font-bold text-[#0F2C59] text-xs sm:text-sm whitespace-nowrap">
              รวมรอคิว: {triageSummary.total} คน
            </span>
            <span className="lg:hidden flex items-center gap-1 text-xs font-semibold text-[#0F2C59] truncate ml-2">
              {rightIcon}
              <span className="truncate">{rightText}</span>
            </span>
          </div>
        </div>

        <div className="hidden lg:flex items-center gap-1.5 font-semibold text-[#0F2C59] shrink-0">
          {rightIcon}
          <span>{rightText}</span>
        </div>
      </div>

      {/* Mobile / Tablet Centered Modal / Bottom Sheet (< 1024px) */}
      {interactive && activeLevel && activeMeta && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-slate-900/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-3"
          onClick={closeAllPopovers}
        >
          <div
            className="w-[92vw] max-w-md mx-auto bg-white rounded-2xl border-2 border-[#0F2C59] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`px-4 py-3 flex items-center justify-between font-bold ${activeMeta.popoverHeaderClass}`}
            >
              <span>
                {activeMeta.labelTh} / {activeMeta.labelEn} ({activeCount} คน)
              </span>
              <button
                type="button"
                onClick={closeAllPopovers}
                className="p-1 rounded-lg hover:bg-black/10 cursor-pointer"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderBreakdownBody(activeCount)}
          </div>
        </div>
      )}
    </footer>
  );
};
