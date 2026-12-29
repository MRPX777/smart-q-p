import React, { useEffect, useState } from 'react';
import { Check, Siren, X } from 'lucide-react';
import { HOSPITAL_EMERGENCY_CODES, type EmergencyCodeDefinition } from '../lib/emergencyCodes';
import { getStationNameTh } from '../lib/stations';
import type { SqpStation, StationCode } from '../types/sqp';

interface CodeCallModalProps {
  isOpen: boolean;
  onClose: () => void;
  stations: SqpStation[];
  defaultStationCode: StationCode;
  onTriggerCode: (params: {
    code: EmergencyCodeDefinition;
    stationCode: StationCode;
    note?: string;
  }) => void;
}

export const CodeCallModal: React.FC<CodeCallModalProps> = ({
  isOpen,
  onClose,
  stations,
  defaultStationCode,
  onTriggerCode,
}) => {
  const [selectedCode, setSelectedCode] = useState<EmergencyCodeDefinition | null>(null);
  const [locationCode, setLocationCode] = useState<StationCode>(defaultStationCode);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (isOpen) {
      setSelectedCode(null);
      setLocationCode(defaultStationCode);
      setNote('');
    }
  }, [isOpen, defaultStationCode]);

  if (!isOpen) return null;

  const handleConfirm = () => {
    if (!selectedCode) return;
    onTriggerCode({
      code: selectedCode,
      stationCode: locationCode,
      note: note.trim() || undefined,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
      <div className="bg-white w-[95vw] max-w-3xl max-h-[90dvh] rounded-2xl border-2 border-[#0F2C59] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-[#0F2C59] text-white px-4 sm:px-5 py-3 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Siren className="w-5 h-5 text-white shrink-0" />
            <h2 className="font-heading text-sm sm:text-lg font-bold truncate">
              ประกาศเหตุฉุกเฉิน / EMERGENCY CODE CALL
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-white/15 cursor-pointer shrink-0"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-3.5 sm:p-5 overflow-y-auto space-y-3 flex-1">
          {/* Location & Optional Note */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3.5">
            <div>
              <label className="block text-xs sm:text-sm font-bold text-[#0F2C59] mb-1">
                จุดเกิดเหตุ / สถานที่
              </label>
              <select
                value={locationCode}
                onChange={(e) => setLocationCode(e.target.value as StationCode)}
                className="w-full rounded-xl border border-slate-300 bg-white pl-3 pr-8 py-2 text-xs sm:text-sm font-semibold text-[#0F2C59] truncate focus:border-[#0F2C59] focus:outline-none"
              >
                {stations
                  .filter((s) => s.is_staff_eligible)
                  .map((s) => (
                    <option key={s.station_code} value={s.station_code}>
                      {s.name_th}
                      {s.name_en ? ` (${s.name_en})` : ''}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-bold text-[#0F2C59] mb-1">
                หมายเหตุเพิ่มเติม (Optional)
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="ระบุรายละเอียดสั้นๆ (ถ้ามี)..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm text-[#0F2C59] focus:border-[#0F2C59] focus:outline-none"
              />
            </div>
          </div>

          {/* 2-Column Mobile / 4-Column Tablet+ Grid of All 8 Hospital Emergency Codes */}
          <div>
            <label className="block text-xs sm:text-sm font-bold text-[#0F2C59] mb-1.5">
              เลือกรหัสประกาศเหตุฉุกเฉิน (8 รหัสมาตรฐานโรงพยาบาล)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {HOSPITAL_EMERGENCY_CODES.map((code) => {
                const isSelected = selectedCode?.code_type === code.code_type;
                return (
                  <button
                    key={code.code_type}
                    type="button"
                    onClick={() => setSelectedCode(code)}
                    className={`relative rounded-xl p-2.5 flex flex-col items-start gap-1 text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#F8FAFC] border-2 border-[#0F2C59] shadow-sm'
                        : 'bg-white border border-slate-300 hover:border-[#0F2C59]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full gap-1">
                      <span
                        className="px-2 py-0.5 rounded-md text-white font-heading font-extrabold text-[11px] leading-tight tracking-wide shadow-xs"
                        style={{ backgroundColor: code.badge_color }}
                      >
                        {code.code_type}
                      </span>
                      {isSelected && (
                        <span className="w-4 h-4 rounded-full bg-[#0F2C59] text-white flex items-center justify-center shrink-0">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <div className="font-bold text-xs text-[#0F2C59] leading-tight line-clamp-2">
                      {code.code_title_th}
                    </div>
                    <div className="text-[10px] font-medium text-slate-500 leading-tight line-clamp-1">
                      {code.code_title_en}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 1-Step Confirmation Summary */}
          {selectedCode && (
            <div className="rounded-xl border-2 border-[#0F2C59] bg-[#F8FAFC] px-3 py-2 flex flex-wrap items-center gap-2">
              <span
                className="px-2.5 py-0.5 rounded-md text-white font-heading font-bold text-xs"
                style={{ backgroundColor: selectedCode.badge_color }}
              >
                {selectedCode.code_type}
              </span>
              <span className="text-xs sm:text-sm font-bold text-[#0F2C59]">
                {selectedCode.code_title_th} • {getStationNameTh(locationCode)}
              </span>
            </div>
          )}
        </div>

        {/* Fixed Footer Actions */}
        <div className="shrink-0 border-t border-slate-200 bg-white px-4 sm:px-5 py-3 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 sm:px-4 py-3 rounded-xl border-2 border-[#0F2C59] bg-white hover:bg-slate-50 text-[#0F2C59] font-bold text-xs sm:text-sm whitespace-nowrap cursor-pointer"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!selectedCode}
            className="inline-flex items-center justify-center gap-1.5 px-4 sm:px-5 py-3 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-heading font-bold text-sm whitespace-nowrap shadow-sm cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Siren className="w-4 h-4 shrink-0" />
            <span>ยืนยันประกาศเหตุฉุกเฉิน</span>
          </button>
        </div>
      </div>
    </div>
  );
};
