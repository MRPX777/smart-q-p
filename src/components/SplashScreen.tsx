import React, { useEffect, useState } from 'react';

interface SplashScreenProps {
  onFinish: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onFinish }) => {
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    const fadeTimer = setTimeout(() => {
      setFadingOut(true);
    }, 2000);

    const doneTimer = setTimeout(() => {
      onFinish();
    }, 2400);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, [onFinish]);

  return (
    <div
      className={`fixed inset-0 z-50 w-screen h-screen flex flex-col items-center justify-center overflow-hidden transition-opacity duration-400 ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        background: 'linear-gradient(155deg, #FFFFFF 0%, #F1F5F9 55%, #E2E8F0 100%)',
      }}
    >
      {/* Center Logo & Titles */}
      <div className="relative z-10 flex flex-col items-center text-center px-6 -mt-10">
        <div className="w-28 h-28 rounded-3xl bg-white shadow-lg border border-slate-200/80 flex items-center justify-center p-4 mb-6">
          <img
            src="/images/logo.png"
            alt="SMART Q P Logo"
            className="w-full h-full object-contain"
          />
        </div>

        <h1 className="font-heading text-5xl md:text-6xl font-extrabold tracking-tight text-[#0F2C59] mb-3">
          SMART Q P
        </h1>
        <p className="text-2xl md:text-3xl font-semibold text-[#102A43] mb-1">
          ระบบบริหารคิวโรงพยาบาลอัจฉริยะ
        </p>
        <p className="text-sm md:text-base font-bold tracking-[0.22em] text-[#0F2C59]/75 uppercase">
          HOSPITAL QUEUE SYSTEM
        </p>
      </div>

      {/* Subtle Translucent Dashboard & ECG Wave Graphic at Bottom */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-44 opacity-25 overflow-hidden">
        <svg
          viewBox="0 0 1440 200"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-full preserve-3d"
          preserveAspectRatio="none"
        >
          {/* Left subtle wireframe card */}
          <rect x="60" y="50" width="260" height="140" rx="12" stroke="#0F2C59" strokeWidth="2" fill="#FFFFFF" fillOpacity="0.5" />
          <line x1="80" y1="78" x2="180" y2="78" stroke="#0F2C59" strokeWidth="3" strokeOpacity="0.4" />
          <line x1="80" y1="100" x2="290" y2="100" stroke="#0F2C59" strokeWidth="1.5" strokeOpacity="0.25" />

          {/* Right subtle wireframe card */}
          <rect x="1120" y="50" width="260" height="140" rx="12" stroke="#0F2C59" strokeWidth="2" fill="#FFFFFF" fillOpacity="0.5" />
          <line x1="1140" y1="78" x2="1260" y2="78" stroke="#0F2C59" strokeWidth="3" strokeOpacity="0.4" />

          {/* Continuous ECG Pulse Line */}
          <path
            d="M0 135 L320 135 L350 135 L370 100 L392 170 L416 65 L438 160 L458 122 L475 135 L960 135 L990 135 L1010 102 L1032 168 L1054 70 L1076 158 L1095 124 L1112 135 L1440 135"
            stroke="#0F2C59"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {/* Bottom Loading Text */}
      <div className="absolute bottom-6 inset-x-0 text-center px-4 z-10">
        <p className="text-sm md:text-base font-medium text-[#102A43]">
          กำลังเริ่มต้นระบบ... / Loading system... •{' '}
          <span className="font-bold text-[#0F2C59]">
            โรงพยาบาลองค์การบริหารส่วนจังหวัดระยอง
          </span>
        </p>
      </div>
    </div>
  );
};
