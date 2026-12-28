import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, MapPin, Settings, Siren, Volume2, VolumeX } from 'lucide-react';
import {
  getVoiceSettings,
  saveVoiceSettings,
  updateActiveAudioSpeed,
  type VoiceSettings,
  type VoiceSpeed,
} from '../lib/speech';
import { getStationNameTh, TV_ZONE_MAP } from '../lib/stations';
import { formatThaiDateTime, getDestinationPrompt } from '../lib/triage';
import type { LiveTriageSummary, SqpCodeCallLog, SqpQueue, TvZoneCode } from '../types/sqp';
import { TriageBadge } from './TriageBadge';
import { TriagePopoverBar } from './TriagePopoverBar';

interface TvDisplayScreenProps {
  tvZone: TvZoneCode;
  queues: SqpQueue[];
  waitingQueues: SqpQueue[];
  activeCodeCall: SqpCodeCallLog | null;
  isOnline: boolean;
  blinkTrigger: number;
  isAnnouncing: boolean;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onTestVoice: () => void;
  onExitTv: () => void;
}

export const TvDisplayScreen: React.FC<TvDisplayScreenProps> = ({
  tvZone,
  queues,
  waitingQueues,
  activeCodeCall,
  isOnline,
  blinkTrigger,
  isAnnouncing,
  soundEnabled,
  onToggleSound,
  onTestVoice,
  onExitTv,
}) => {
  const [now, setNow] = useState(() => new Date());
  const [isBlinking, setIsBlinking] = useState(false);
  const [voiceMenuOpen, setVoiceMenuOpen] = useState(false);
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(() => getVoiceSettings());

  const updateVoiceSettings = (patch: Partial<VoiceSettings>) => {
    const next = { ...voiceSettings, ...patch };
    setVoiceSettings(next);
    saveVoiceSettings(next);
    if (patch.speed !== undefined) {
      updateActiveAudioSpeed(patch.speed);
    }
  };

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (blinkTrigger === 0) return;
    setIsBlinking(true);
    const timer = setTimeout(() => setIsBlinking(false), 2800);
    return () => clearTimeout(timer);
  }, [blinkTrigger]);

  const zoneConfig = TV_ZONE_MAP[tvZone];
  const zoneStations = zoneConfig.stations;

  const zoneQueues = useMemo(
    () =>
      queues.filter(
        (q) =>
          zoneStations.includes(q.assigned_room_code) ||
          zoneStations.includes(q.current_station_code)
      ),
    [queues, zoneStations]
  );

  const zoneWaitingQueues = useMemo(
    () =>
      waitingQueues.filter(
        (q) =>
          zoneStations.includes(q.assigned_room_code) ||
          zoneStations.includes(q.current_station_code)
      ),
    [waitingQueues, zoneStations]
  );

  const zoneTriageSummary: LiveTriageSummary = useMemo(() => {
    const summary: LiveTriageSummary = { RED: 0, YELLOW: 0, GREEN: 0, WHITE: 0, total: 0 };
    for (const q of zoneWaitingQueues) {
      summary[q.triage_level] += 1;
      summary.total += 1;
    }
    return summary;
  }, [zoneWaitingQueues]);

  // Current serving queue for this TV Zone
  const nowServing = useMemo(() => {
    const servingList = zoneQueues
      .filter((q) => q.status === 'SERVING')
      .sort((a, b) => {
        const ta = a.called_at ? new Date(a.called_at).getTime() : 0;
        const tb = b.called_at ? new Date(b.called_at).getTime() : 0;
        return tb - ta;
      });
    return servingList[0] ?? null;
  }, [zoneQueues]);

  // Top 4 next patients in this TV Zone
  const nextPatients = useMemo(() => {
    return zoneWaitingQueues.slice(0, 4);
  }, [zoneWaitingQueues]);

  // Last 3 recently called queues in this TV Zone (excluding current nowServing)
  const recentlyCalled = useMemo(() => {
    return zoneQueues
      .filter((q) => q.called_at && q.id !== nowServing?.id)
      .sort((a, b) => new Date(b.called_at!).getTime() - new Date(a.called_at!).getTime())
      .slice(0, 3);
  }, [zoneQueues, nowServing]);

  const dest = nowServing ? getDestinationPrompt(nowServing.assigned_room_code) : null;

  return (
    <div className="min-h-screen h-screen flex flex-col bg-[#F8FAFC] text-[#0F2C59] overflow-hidden relative">
      {/* Solid Dark Navy Top Accent Bar */}
      <div className="h-3 w-full bg-[#0F2C59] shrink-0" />

      {/* Top Header */}
      <header className="bg-white border-b border-slate-200 px-6 py-3 shrink-0 shadow-xs">
        <div className="max-w-[1800px] mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img src="/images/logo.png" alt="SMART Q P" className="w-10 h-10 object-contain" />
            <span className="font-heading text-2xl font-extrabold tracking-tight text-[#0F2C59] whitespace-nowrap">
              SMART Q P
            </span>
          </div>

          <div className="flex items-center gap-2.5 text-center font-heading text-lg md:text-2xl font-bold text-[#0F2C59]">
            <MapPin className="w-6 h-6 text-[#0F2C59] shrink-0" />
            <span>{zoneConfig.header_title}</span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="text-right leading-tight">
              <div className="text-base md:text-lg font-bold text-[#0F2C59] whitespace-nowrap">
                {formatThaiDateTime(now)}
              </div>
              <div className="text-[11px] font-semibold text-slate-600 whitespace-nowrap">
                เสียงไทย: ไฟล์เสียงผู้หญิง (Offline MP3)
              </div>
            </div>
            <button
              type="button"
              onClick={onTestVoice}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#0F2C59] bg-white hover:bg-slate-50 text-[#0F2C59] font-bold text-xs whitespace-nowrap cursor-pointer"
              title="ทดสอบเสียงประกาศ (ไทย-อังกฤษ)"
            >
              <Volume2 className="w-4 h-4" />
              <span>ทดสอบเสียง / Test Voice</span>
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setVoiceMenuOpen((prev) => !prev)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-[#0F2C59] font-bold text-xs whitespace-nowrap cursor-pointer"
                title="ตั้งค่าเสียงประกาศ"
              >
                <Settings className="w-4 h-4" />
                <span className="hidden md:inline">ตั้งค่าเสียง</span>
              </button>

              {voiceMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-72 bg-white rounded-xl border-2 border-[#0F2C59] shadow-2xl z-50 overflow-hidden text-left">
                  <div className="bg-[#0F2C59] text-white px-4 py-2.5 text-xs font-bold flex items-center justify-between">
                    <span>ตั้งค่าเสียงประกาศ (VOICE SETTINGS)</span>
                    <button
                      type="button"
                      onClick={() => setVoiceMenuOpen(false)}
                      className="text-white/80 hover:text-white cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                  <div className="p-3.5 space-y-3 text-xs text-[#0F2C59]">
                    <div>
                      <div className="font-bold mb-1.5">ความเร็วเสียงพูด (Speed)</div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            { val: 1, label: 'ช้า (1.0x)' },
                            { val: 1.2, label: 'พอดีมาตรฐาน (1.20x)' },
                            { val: 1.35, label: 'กระชับ (1.35x)' },
                            { val: 1.5, label: 'เร็ว (1.50x)' },
                          ] as { val: VoiceSpeed; label: string }[]
                        ).map((opt) => (
                          <button
                            key={opt.val}
                            type="button"
                            onClick={() => updateVoiceSettings({ speed: opt.val })}
                            className={`py-1.5 px-2 rounded-lg font-bold border cursor-pointer ${
                              voiceSettings.speed === opt.val
                                ? 'bg-[#0F2C59] text-white border-[#0F2C59]'
                                : 'bg-[#F8FAFC] text-[#0F2C59] border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="font-bold mb-1.5">โหมดเสียงไทย</div>
                      <div className="w-full text-left py-2 px-2.5 rounded-lg font-bold border bg-[#0F2C59] text-white border-[#0F2C59]">
                        เสียงไทย: ไฟล์เสียงผู้หญิง (Offline MP3)
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={onToggleSound}
              className="p-2 rounded-lg border border-slate-300 hover:bg-slate-100 text-[#0F2C59] cursor-pointer"
              title={soundEnabled ? 'ปิดเสียงประกาศ' : 'เปิดเสียงประกาศ'}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onExitTv}
              className="p-2 rounded-lg border border-slate-300 hover:bg-slate-100 text-[#0F2C59] cursor-pointer"
              title="กลับหน้าตั้งค่า"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main 16:9 Split Content (70% Left / 30% Right) */}
      <main className="flex-1 p-5 md:p-6 max-w-[1800px] w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-0">
        {/* Left Main Calling Card (~70% -> 8 cols) */}
        <section
          className={`lg:col-span-8 bg-white rounded-2xl border-2 border-[#0F2C59] shadow-lg overflow-hidden flex flex-col transition-all ${
            isBlinking || isAnnouncing ? 'animate-tv-call' : ''
          }`}
        >
          <div className="relative bg-[#0F2C59] text-white px-6 py-4 text-center shrink-0">
            <h1 className="font-heading text-2xl md:text-3xl font-bold tracking-wide">
              คิวปัจจุบันที่เรียก / NOW SERVING
            </h1>
            {isAnnouncing && (
              <span className="absolute right-4 top-1/2 -translate-y-1/2 hidden md:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white text-[#0F2C59] text-xs font-bold animate-pulse whitespace-nowrap">
                <Volume2 className="w-3.5 h-3.5 shrink-0" />
                <span>กำลังประกาศเสียง (ไทย / EN)...</span>
              </span>
            )}
          </div>

          <div
            className="flex-1 flex flex-col justify-between px-6 pt-6 pb-8 text-center min-h-0"
            style={{ containerType: 'inline-size' }}
          >
            {nowServing && dest ? (
              <>
                <div className="flex-1 flex items-center justify-center min-h-0">
                  <div
                    className="font-heading font-extrabold tv-queue-number tracking-[0.04em] leading-[0.9] select-none whitespace-nowrap"
                    style={{
                      fontSize:
                        nowServing.queue_number.length >= 4
                          ? 'clamp(11rem, 19.5vw, 24rem)'
                          : 'clamp(13rem, 23vw, 28rem)',
                    }}
                  >
                    {nowServing.queue_number}
                  </div>
                </div>

                <div className="mt-auto pb-2 flex flex-col items-center gap-3">
                  <div
                    className="flex items-center justify-center gap-2.5 font-heading font-bold text-[#0F2C59] whitespace-nowrap max-w-full"
                    style={{ fontSize: 'clamp(1.25rem, 2.85cqw, 1.875rem)' }}
                  >
                    <span>
                      {dest.th} / {dest.en}
                    </span>
                    <ArrowRight className="w-[1em] h-[1em] stroke-[2.75] shrink-0" />
                  </div>

                  <div>
                    <TriageBadge level={nowServing.triage_level} size="tv" />
                  </div>
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-slate-400 font-heading text-3xl font-bold">
                รอเรียกคิวถัดไป / STANDBY
              </div>
            )}
          </div>
        </section>

        {/* Right Secondary Panels (~30% -> 4 cols) */}
        <div className="lg:col-span-4 flex flex-col gap-6 min-h-0">
          {/* Top Box: Next Patients (Queue Number + Target Room Label + Triage Badge) */}
          <section className="flex-1 bg-white rounded-2xl border-2 border-[#0F2C59] shadow-md overflow-hidden flex flex-col min-h-0">
            <div className="bg-[#0F2C59] text-white px-5 py-3 text-center shrink-0">
              <h2 className="font-heading text-lg font-bold tracking-wide">
                คิวถัดไป / NEXT PATIENTS
              </h2>
            </div>

            <div className="p-4 flex-1 flex flex-col justify-center divide-y divide-slate-200">
              {nextPatients.length === 0 ? (
                <div className="text-center text-slate-400 font-semibold py-6">
                  ไม่มีคิวรอถัดไป
                </div>
              ) : (
                nextPatients.map((q) => (
                  <div
                    key={q.id}
                    className="py-3 px-2 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-baseline gap-2 min-w-0">
                      <span className="font-heading text-2xl xl:text-3xl font-extrabold text-[#0F2C59] shrink-0">
                        {q.queue_number}
                      </span>
                      <span className="text-sm xl:text-base font-bold text-[#0F2C59] truncate">
                        • {getStationNameTh(q.assigned_room_code)}
                      </span>
                    </div>
                    <TriageBadge level={q.triage_level} size="sm" />
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Bottom Box: Recently Called */}
          <section className="bg-white rounded-2xl border-2 border-[#0F2C59] shadow-md overflow-hidden flex flex-col shrink-0">
            <div className="bg-[#0F2C59] text-white px-5 py-3 text-center">
              <h2 className="font-heading text-lg font-bold tracking-wide">
                คิวที่เรียกก่อนหน้า / RECENTLY CALLED
              </h2>
            </div>

            <div className="p-4 grid grid-cols-3 gap-3">
              {recentlyCalled.length === 0 ? (
                <div className="col-span-3 text-center text-slate-400 text-sm py-3">
                  ยังไม่มีประวัติคิวที่เรียกก่อนหน้า
                </div>
              ) : (
                recentlyCalled.map((q) => (
                  <div
                    key={q.id}
                    className="rounded-xl bg-slate-100 border border-slate-200 py-3 px-2 text-center font-heading text-2xl font-extrabold text-[#0F2C59]"
                  >
                    {q.queue_number}
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </main>

      {/* Bottom Status Bar (Zone-scoped) */}
      <TriagePopoverBar
        waitingQueues={zoneWaitingQueues}
        triageSummary={zoneTriageSummary}
        rightText={`SMART Q P SYSTEM • ${isOnline ? 'ONLINE' : 'OFFLINE'}`}
        nowMs={now.getTime()}
        interactive={false}
      />

      {/* High-Visibility Flashing CODE CALL Emergency Overlay (zero exit delay) */}
      {activeCodeCall && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center text-white p-8 text-center transition-none"
          style={{
            backgroundColor: activeCodeCall.badge_color || '#DC2626',
          }}
        >
          <div className="bg-black/20 border-4 border-white rounded-3xl p-10 max-w-4xl w-full shadow-2xl space-y-5 animate-pulse">
            <div className="flex justify-center">
              <Siren className="w-24 h-24 text-white animate-bounce" />
            </div>
            <h2 className="font-heading text-5xl md:text-8xl font-extrabold tracking-wider">
              {activeCodeCall.code_type || 'CODE CALL'}
            </h2>
            <p className="font-heading text-2xl md:text-4xl font-bold">
              {activeCodeCall.code_title_th} / {activeCodeCall.code_title_en}
            </p>
            <p className="font-heading text-2xl md:text-3xl font-bold bg-white/20 inline-block px-6 py-2 rounded-2xl">
              จุดเกิดเหตุ: {activeCodeCall.station_name_th}
            </p>
            {activeCodeCall.note && (
              <p className="text-lg md:text-2xl font-semibold text-white/95">
                หมายเหตุ: {activeCodeCall.note}
              </p>
            )}
            <p className="text-base md:text-lg font-semibold text-white/90">
              ผู้ประกาศ: {activeCodeCall.triggered_by || activeCodeCall.staff_name} • เวลา{' '}
              {new Date(activeCodeCall.triggered_at).toLocaleTimeString('th-TH', {
                hour: '2-digit',
                minute: '2-digit',
              })}{' '}
              น.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
