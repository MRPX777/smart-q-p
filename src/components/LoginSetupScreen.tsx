import React, { useEffect, useState } from 'react';
import {
  Check,
  CreditCard,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Monitor,
  Siren,
  Stethoscope,
  UserCheck,
  Volume2,
  Wifi,
} from 'lucide-react';
import { announceBilingualQueue } from '../lib/speech';
import {
  isWebAuthnSupported,
  lookupStaffByUserId,
  lookupStaffByUsername,
  signInWithPasskey,
} from '../lib/passkeyAuth';
import { TV_ZONES } from '../lib/stations';
import { isSupabaseConfigured, supabase } from '../lib/supabaseClient';
import { formatThaiDateTime } from '../lib/triage';
import type { SqpStaffRole, SqpStation, StationCode, TvZoneCode } from '../types/sqp';

export interface AuthenticatedStaffSession {
  userId?: string | null;
  username: string;
  fullName: string;
  stationCode: StationCode;
}

interface LoginSetupScreenProps {
  stations: SqpStation[];
  isOnline: boolean;
  onLoginStaff: (session: AuthenticatedStaffSession) => void;
  onLaunchTv: (tvZone: TvZoneCode) => void;
}

const TV_ZONE_ICONS: Record<TvZoneCode, React.ReactNode> = {
  TV_ZONE_1_ER: <Siren className="w-7 h-7 text-[#0F2C59]" />,
  TV_ZONE_2_OPD: <Stethoscope className="w-7 h-7 text-[#0F2C59]" />,
  TV_ZONE_3_PHARM_FIN: <CreditCard className="w-7 h-7 text-[#0F2C59]" />,
};

export const LoginSetupScreen: React.FC<LoginSetupScreenProps> = ({
  stations,
  isOnline,
  onLoginStaff,
  onLaunchTv,
}) => {
  const staffStations = stations.filter((s) => s.is_staff_eligible);

  const [loginTab, setLoginTab] = useState<'PASSWORD' | 'PASSKEY'>('PASSWORD');
  const [identifier, setIdentifier] = useState('เจ้าหน้าที่คัดกรอง');
  const [password, setPassword] = useState('••••••••');
  const [showPassword, setShowPassword] = useState(false);
  const [staffStation, setStaffStation] = useState<StationCode>('TRIAGE_GATE');
  const [selectedTvZone, setSelectedTvZone] = useState<TvZoneCode>('TV_ZONE_2_OPD');
  const [authError, setAuthError] = useState<string | null>(null);
  const [passkeyError, setPasskeyError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [now, setNow] = useState(() => new Date());

  // SSO Session state
  const [ssoUser, setSsoUser] = useState<{
    userId: string;
    fullName: string;
    username: string;
  } | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  // Keep selected staffStation synced with loaded Supabase stations
  useEffect(() => {
    if (staffStations.length > 0 && !staffStations.some((s) => s.station_code === staffStation)) {
      setStaffStation(staffStations[0].station_code);
    }
  }, [staffStations, staffStation]);

  // SSO / Existing Supabase Session Check
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    let active = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!active || !data.session?.user) return;
      const user = data.session.user;
      const profile = await lookupStaffByUserId(user.id);
      if (!active) return;

      const fullName =
        profile?.full_name ||
        (user.user_metadata?.full_name as string | undefined) ||
        user.email ||
        'เจ้าหน้าที่';
      const username = profile?.username || user.email || user.id;
      if (profile?.default_station_code) {
        setStaffStation(profile.default_station_code);
      }
      setSsoUser({ userId: user.id, fullName, username });
    });

    return () => {
      active = false;
    };
  }, []);

  const handleStaffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const rawId = identifier.trim();
    if (!rawId) {
      setAuthError('กรุณากรอกอีเมลหรือชื่อผู้ใช้งาน (Email / Username)');
      return;
    }

    setSubmitting(true);
    try {
      if (isSupabaseConfigured && supabase) {
        let emailToUse = rawId;
        let profile: SqpStaffRole | null = null;

        if (!rawId.includes('@')) {
          profile = await lookupStaffByUsername(rawId);
          if (profile?.email) {
            emailToUse = profile.email;
          } else {
            setAuthError('ไม่พบบัญชีผู้ใช้งานนี้ในระบบ (กรุณากรอกอีเมลหรือตรวจสอบ sqp_staff_roles)');
            setSubmitting(false);
            return;
          }
        }

        const { data, error } = await supabase.auth.signInWithPassword({
          email: emailToUse,
          password,
        });
        if (error) {
          setAuthError(`เข้าสู่ระบบไม่สำเร็จ: ${error.message}`);
          setSubmitting(false);
          return;
        }

        if (!profile && data.user?.id) {
          profile = await lookupStaffByUserId(data.user.id);
        }

        const displayName =
          profile?.full_name ||
          (data.user?.user_metadata?.full_name as string | undefined) ||
          data.user?.email ||
          rawId;

        onLoginStaff({
          userId: data.user?.id,
          username: profile?.username ?? rawId,
          fullName: displayName,
          stationCode: staffStation,
        });
      } else {
        onLoginStaff({
          userId: `local-${rawId}`,
          username: rawId,
          fullName: rawId,
          stationCode: staffStation,
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasskeyLogin = async () => {
    setPasskeyError(null);
    setSubmitting(true);
    try {
      const res = await signInWithPasskey();
      if (!res.ok) {
        setPasskeyError(res.error || 'ไม่สามารถเข้าสู่ระบบด้วย Passkey ได้');
        return;
      }
      onLoginStaff({
        userId: res.userId,
        username: res.username || 'เจ้าหน้าที่',
        fullName: res.fullName || 'เจ้าหน้าที่',
        stationCode: staffStation,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSsoContinue = () => {
    if (!ssoUser) return;
    onLoginStaff({
      userId: ssoUser.userId,
      username: ssoUser.username,
      fullName: ssoUser.fullName,
      stationCode: staffStation,
    });
  };

  const handleSsoSignOut = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSsoUser(null);
  };

  const webAuthnSupported = isWebAuthnSupported();

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F2C59] overflow-x-hidden">
      {/* Dark Navy Top Accent Line */}
      <div className="h-2.5 w-full bg-[#0F2C59]" />

      {/* Top Header */}
      <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 shadow-xs">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            <img src="/images/logo.png" alt="SMART Q P" className="w-8 h-8 sm:w-9 sm:h-9 object-contain" />
            <span className="font-heading text-xl sm:text-2xl font-extrabold tracking-tight text-[#0F2C59] whitespace-nowrap">
              SMART Q P
            </span>
          </div>

          <h1 className="font-heading text-base sm:text-xl md:text-2xl font-bold text-[#0F2C59] text-center order-3 sm:order-2 w-full sm:w-auto">
            โรงพยาบาลองค์การบริหารส่วนจังหวัดระยอง
          </h1>

          <div className="text-right text-xs md:text-sm order-2 sm:order-3">
            <div className="flex items-center justify-end gap-1.5 font-semibold text-[#102A43] whitespace-nowrap">
              <Wifi className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#0F2C59]" />
              <span>
                {isOnline ? 'เชื่อมต่อระบบ LAN • LAN Connected' : 'โหมดออฟไลน์ • Offline'}
              </span>
            </div>
            <div className="text-slate-600 font-medium whitespace-nowrap">{formatThaiDateTime(now)}</div>
          </div>
        </div>
      </header>

      {/* Main Split Two-Card Layout (Side-by-side on Tablet Portrait md: and Desktop) */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 md:p-8">
        <div className="w-full max-w-5xl xl:max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
          {/* Left Card: Dual-Mode Staff Login */}
          <section className="bg-white rounded-2xl border-2 border-[#0F2C59] shadow-md overflow-hidden flex flex-col">
            <div className="bg-[#0F2C59] text-white px-4 py-3.5 text-center">
              <h2 className="font-heading text-base sm:text-xl font-bold tracking-wide">
                โหมดเจ้าหน้าที่ / STAFF LOGIN
              </h2>
            </div>

            <div className="p-4 sm:p-6 flex-1 flex flex-col gap-4 sm:gap-5">
              {/* SSO Active Session Banner */}
              {ssoUser && (
                <div className="rounded-xl border-2 border-[#0F2C59] bg-[#F8FAFC] p-4 space-y-3">
                  <div className="flex items-center gap-2.5 text-[#0F2C59] font-bold">
                    <UserCheck className="w-5 h-5 shrink-0" />
                    <span>ยินดีต้อนรับกลับ: {ssoUser.fullName}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSsoContinue}
                      className="flex-1 rounded-xl bg-[#0F2C59] hover:bg-[#102A43] text-white font-bold text-sm py-2.5 px-4 cursor-pointer"
                    >
                      เข้าสู่ระบบด้วยเซสชันปัจจุบัน / CONTINUE
                    </button>
                    <button
                      type="button"
                      onClick={handleSsoSignOut}
                      className="rounded-xl border border-[#0F2C59] bg-white hover:bg-slate-100 text-[#0F2C59] font-bold text-sm py-2.5 px-3 cursor-pointer"
                    >
                      สลับบัญชี
                    </button>
                  </div>
                </div>
              )}

              {/* Segmented Tab Switcher (Clinical White & Dark Navy ONLY) */}
              <div className="grid grid-cols-2 rounded-xl border-2 border-[#0F2C59] p-1 bg-[#F8FAFC]">
                <button
                  type="button"
                  onClick={() => {
                    setAuthError(null);
                    setPasskeyError(null);
                    setLoginTab('PASSWORD');
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-lg text-xs sm:text-sm font-bold whitespace-nowrap transition-colors cursor-pointer ${
                    loginTab === 'PASSWORD'
                      ? 'bg-[#0F2C59] text-white shadow-xs'
                      : 'text-[#0F2C59] hover:bg-white'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  <span>รหัสผ่าน</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthError(null);
                    setPasskeyError(null);
                    setLoginTab('PASSKEY');
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-lg text-xs sm:text-sm font-bold whitespace-nowrap transition-colors cursor-pointer ${
                    loginTab === 'PASSKEY'
                      ? 'bg-[#0F2C59] text-white shadow-xs'
                      : 'text-[#0F2C59] hover:bg-white'
                  }`}
                >
                  <Fingerprint className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  <span>Face ID / Passkey</span>
                </button>
              </div>

              {loginTab === 'PASSWORD' ? (
                <form onSubmit={handleStaffSubmit} className="flex-1 flex flex-col justify-between gap-5">
                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm font-bold text-[#0F2C59] mb-1.5">
                        อีเมลหรือชื่อผู้ใช้งาน (Email / Username)
                      </label>
                      <input
                        type="text"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="อีเมลหรือชื่อผู้ใช้งาน (Email / Username)"
                        className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-[#0F2C59] focus:border-[#0F2C59] focus:outline-none focus:ring-2 focus:ring-[#0F2C59]/20"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-bold text-[#0F2C59] mb-1.5">
                        รหัสผ่าน (Password)
                      </label>
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="รหัสผ่าน (Password)"
                          className="w-full rounded-xl border border-slate-300 bg-white pl-4 pr-11 py-3 text-base text-[#0F2C59] focus:border-[#0F2C59] focus:outline-none focus:ring-2 focus:ring-[#0F2C59]/20"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#0F2C59]/70 hover:text-[#0F2C59] cursor-pointer"
                          title={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                        >
                          {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-bold text-[#0F2C59] mb-1.5">
                        จุดบริการ / ห้องตรวจ (8 จุดบริการ + จุดคัดกรอง)
                      </label>
                      <select
                        value={staffStation}
                        onChange={(e) => setStaffStation(e.target.value as StationCode)}
                        className="w-full rounded-xl border border-slate-300 bg-white pl-3 pr-8 py-2.5 sm:py-3 text-xs sm:text-sm font-medium text-[#0F2C59] truncate focus:border-[#0F2C59] focus:outline-none focus:ring-2 focus:ring-[#0F2C59]/20"
                      >
                        {staffStations.map((st) => (
                          <option key={st.station_code} value={st.station_code}>
                            {st.name_th}
                            {st.name_en ? ` (${st.name_en})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    {authError && (
                      <p className="text-sm font-semibold text-[#DC2626] bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                        {authError}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full rounded-xl bg-[#0F2C59] hover:bg-[#102A43] text-white font-heading font-bold text-lg py-3.5 shadow-sm transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {submitting ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ / LOGIN'}
                  </button>
                </form>
              ) : (
                <div className="flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <label className="block text-sm font-bold text-[#0F2C59] mb-1.5">
                      จุดบริการ / ห้องตรวจ
                    </label>
                    <select
                      value={staffStation}
                      onChange={(e) => setStaffStation(e.target.value as StationCode)}
                      className="w-full rounded-xl border border-slate-300 bg-white pl-3 pr-8 py-2.5 sm:py-3 text-xs sm:text-sm font-medium text-[#0F2C59] truncate focus:border-[#0F2C59] focus:outline-none focus:ring-2 focus:ring-[#0F2C59]/20"
                    >
                      {staffStations.map((st) => (
                        <option key={st.station_code} value={st.station_code}>
                          {st.name_th}{st.name_en ? ` (${st.name_en})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Clinical White & Dark Navy Biometric Prompt Box */}
                  <div className="flex-1 rounded-2xl border-2 border-[#0F2C59] bg-[#F8FAFC] p-6 flex flex-col items-center justify-center text-center gap-4">
                    <div className="w-24 h-28 rounded-full border-2 border-dashed border-[#0F2C59] bg-white flex items-center justify-center shadow-xs">
                      <Fingerprint className="w-12 h-12 text-[#0F2C59]" />
                    </div>

                    <div className="space-y-1">
                      <p className="font-heading font-bold text-base text-[#0F2C59]">
                        ยืนยันตัวตนด้วย Face ID / สแกนนิ้ว / Windows Hello
                      </p>
                      <p className="text-xs md:text-sm font-medium text-slate-600">
                        รองรับ Face ID บนมือถือ, สแกนนิ้ว และ Windows Hello (ใช้บัญชีเดียวกับ Dashboard)
                      </p>
                    </div>

                    {!webAuthnSupported && (
                      <p className="text-xs font-bold text-[#DC2626] bg-red-50 border border-red-200 rounded-lg px-3 py-1.5">
                        เบราว์เซอร์นี้ไม่รองรับ WebAuthn / Passkey
                      </p>
                    )}

                    {passkeyError && (
                      <p className="text-xs md:text-sm font-semibold text-[#DC2626] bg-red-50 border border-red-200 rounded-lg px-3 py-2 w-full">
                        {passkeyError}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handlePasskeyLogin}
                    disabled={!webAuthnSupported || submitting}
                    className="w-full rounded-xl bg-[#0F2C59] hover:bg-[#102A43] text-white font-heading font-bold text-lg py-3.5 shadow-sm transition-colors flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
                  >
                    <Fingerprint className="w-5 h-5" />
                    <span>
                      {submitting ? 'กำลังยืนยันตัวตน...' : 'เข้าสู่ระบบด้วย Face ID / Passkey'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Right Card: 3 TV Display Zones Setup */}
          <section className="bg-white rounded-2xl border-2 border-[#0F2C59] shadow-md overflow-hidden flex flex-col">
            <div className="bg-[#0F2C59] text-white px-4 py-3.5 text-center">
              <h2 className="font-heading text-base sm:text-xl font-bold tracking-wide">
                ตั้งค่าจอแสดงผลทีวี / TV DISPLAY SETUP
              </h2>
            </div>

            <div className="p-4 sm:p-6 flex-1 flex flex-col justify-between gap-4 sm:gap-5">
              <div className="space-y-3">
                {TV_ZONES.map((zone) => {
                  const selected = selectedTvZone === zone.zone_code;
                  return (
                    <button
                      key={zone.zone_code}
                      type="button"
                      onClick={() => setSelectedTvZone(zone.zone_code)}
                      className={`relative w-full rounded-xl p-3 sm:p-4 text-left flex items-center gap-3 transition-all cursor-pointer ${
                        selected
                          ? 'bg-[#F8FAFC] border-2 border-[#0F2C59] shadow-sm'
                          : 'bg-white border border-slate-300 hover:border-[#0F2C59]/60'
                      }`}
                    >
                      <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                        {TV_ZONE_ICONS[zone.zone_code]}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="font-heading font-bold text-[13px] sm:text-base text-[#0F2C59] leading-snug whitespace-nowrap truncate">
                          {zone.card_title_th}
                        </div>
                        <div className="text-xs font-medium text-slate-600 leading-relaxed mt-0.5">
                          {zone.sub_stations_summary_th}
                        </div>
                      </div>

                      {selected && (
                        <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-[#0F2C59] text-white flex items-center justify-center shrink-0">
                          <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[3]" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => onLaunchTv(selectedTvZone)}
                  className="w-full h-12 px-4 rounded-xl bg-[#0F2C59] hover:bg-[#102A43] text-white font-heading font-bold text-sm sm:text-base whitespace-nowrap shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Monitor className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                  <span>เปิดจอแสดงผลทีวี / LAUNCH TV</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const sample =
                      selectedTvZone === 'TV_ZONE_1_ER'
                        ? { q: 'E001', st: 'ER_ROOM' as StationCode }
                        : selectedTvZone === 'TV_ZONE_3_PHARM_FIN'
                        ? { q: '039', st: 'PHARMACY' as StationCode }
                        : { q: '042', st: 'EXAM_01' as StationCode };
                    announceBilingualQueue(sample.q, sample.st);
                  }}
                  className="w-full py-1.5 text-xs font-bold text-[#0F2C59] hover:underline flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>ทดสอบเสียงประกาศ (ไทย-อังกฤษ)</span>
                </button>
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* Footer */}
      <footer className="py-3 text-center text-xs md:text-sm text-slate-600 border-t border-slate-200 bg-white">
        SMART Q P SYSTEM • โรงพยาบาลองค์การบริหารส่วนจังหวัดระยอง
      </footer>
    </div>
  );
};
