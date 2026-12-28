import React, { useState } from 'react';
import { CheckCircle2, Fingerprint, KeyRound, Trash2, X } from 'lucide-react';
import {
  getRegisteredPasskeys,
  isWebAuthnSupported,
  registerDevicePasskey,
  removeAllLocalPasskeysForUser,
  type StoredPasskey,
} from '../lib/passkeyAuth';

interface PasskeyEnrollModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId?: string | null;
  username: string;
  fullName: string;
}

export const PasskeyEnrollModal: React.FC<PasskeyEnrollModalProps> = ({
  isOpen,
  onClose,
  userId,
  username,
  fullName,
}) => {
  const [passkeys, setPasskeys] = useState<StoredPasskey[]>(() =>
    getRegisteredPasskeys().filter(
      (p) => p.username === username || (userId && p.userId === userId)
    )
  );
  const [statusMsg, setStatusMsg] = useState<string>(
    'ผูก Face ID บนมือถือ, สแกนนิ้ว หรือ Windows Hello เพื่อเข้าสู่ระบบครั้งถัดไปได้ทันที'
  );
  const [busy, setBusy] = useState(false);

  if (!isOpen) return null;

  const supported = isWebAuthnSupported();

  const handleRegister = async () => {
    setBusy(true);
    setStatusMsg('กำลังเรียกหน้าต่างยืนยันตัวตนของอุปกรณ์ (Passkey / Biometrics)...');
    try {
      const res = await registerDevicePasskey({ userId, username, fullName });
      if (!res.ok) {
        setStatusMsg(`ไม่สามารถผูก Passkey ได้: ${res.error}`);
        return;
      }
      setPasskeys(
        getRegisteredPasskeys().filter(
          (p) => p.username === username || (userId && p.userId === userId)
        )
      );
      setStatusMsg('ผูก Face ID / Passkey สำเร็จ! สามารถใช้เข้าสู่ระบบในครั้งถัดไปได้ทันที');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = () => {
    removeAllLocalPasskeysForUser(username, userId);
    setPasskeys([]);
    setStatusMsg('ลบข้อมูล Passkey บนอุปกรณ์นี้เรียบร้อยแล้ว');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-lg rounded-2xl border-2 border-[#0F2C59] shadow-2xl overflow-hidden">
        <div className="bg-[#0F2C59] text-white px-6 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Fingerprint className="w-5 h-5" />
            <h3 className="font-heading text-lg font-bold">
              ผูก Face ID / Passkey (WEBAUTHN)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-white/15 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="flex items-center justify-between text-sm">
            <span className="font-bold text-[#0F2C59]">เจ้าหน้าที่: {fullName}</span>
            <span className="font-semibold text-slate-600">
              Passkey ที่ผูกไว้: {passkeys.length} รายการ
            </span>
          </div>

          <div className="rounded-2xl border-2 border-dashed border-[#0F2C59]/40 bg-[#F8FAFC] p-6 flex flex-col items-center text-center gap-3">
            <div className="w-16 h-16 rounded-full border-2 border-[#0F2C59] bg-white flex items-center justify-center">
              <Fingerprint className="w-9 h-9 text-[#0F2C59]" />
            </div>
            <p className="text-sm font-semibold text-[#102A43]">{statusMsg}</p>
            {!supported && (
              <p className="text-xs font-bold text-[#DC2626]">
                เบราว์เซอร์นี้ไม่รองรับ WebAuthn (กรุณาใช้ Chrome / Edge / Safari รุ่นล่าสุด)
              </p>
            )}
          </div>

          {passkeys.length > 0 && (
            <div className="space-y-1.5 max-h-32 overflow-y-auto">
              {passkeys.map((pk) => (
                <div
                  key={pk.credentialId}
                  className="flex items-center justify-between text-xs bg-[#F8FAFC] border border-slate-200 rounded-lg px-3 py-2"
                >
                  <div className="flex items-center gap-2 font-bold text-[#0F2C59]">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{pk.deviceLabel}</span>
                  </div>
                  <span className="text-slate-500">
                    {new Date(pk.createdAt).toLocaleDateString('th-TH')}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleRemove}
              disabled={busy || passkeys.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#0F2C59] bg-white hover:bg-slate-50 text-[#0F2C59] font-bold text-xs cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-4 h-4" />
              <span>ลบข้อมูล Passkey</span>
            </button>

            <button
              type="button"
              onClick={handleRegister}
              disabled={!supported || busy}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F2C59] hover:bg-[#102A43] text-white font-bold text-sm cursor-pointer disabled:opacity-50"
            >
              <KeyRound className="w-4 h-4" />
              <span>{busy ? 'กำลังดำเนินการ...' : 'ผูก Face ID / Passkey เครื่องนี้'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
