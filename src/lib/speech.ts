import type { EmergencyCodeType, SqpCodeCallLog, StationCode } from '../types/sqp';
import { STATION_MAP } from './stations';

export type VoiceSpeed = 1 | 1.2 | 1.35 | 1.5;
export type ThaiVoiceMode = 'OFFLINE_MP3';

export interface VoiceSettings {
  speed: VoiceSpeed;
  thaiMode: ThaiVoiceMode;
}

export type StationAudioFile =
  | 'ER_ROOM'
  | 'ISOLATION_ROOM'
  | 'EXAM_01'
  | 'EXAM_02'
  | 'TREATMENT_ROOM'
  | 'POST_EXAM'
  | 'PHARMACY'
  | 'FINANCE';

const VOICE_SETTINGS_KEY = 'sqp_voice_settings_v1';

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  speed: 1.2,
  thaiMode: 'OFFLINE_MP3',
};

function normalizeVoiceSpeed(rawSpeed: unknown): VoiceSpeed {
  if (rawSpeed === 1 || rawSpeed === 1.2 || rawSpeed === 1.35 || rawSpeed === 1.5) {
    return rawSpeed;
  }
  return 1.2;
}

export function getVoiceSettings(): VoiceSettings {
  try {
    const raw = localStorage.getItem(VOICE_SETTINGS_KEY);
    if (!raw) return DEFAULT_VOICE_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<VoiceSettings>;
    const numericSpeed = typeof parsed.speed === 'number' ? parsed.speed : Number(parsed.speed);
    // Override old < 1.0 saved values (e.g. 0.80 / 0.88 / 0.98) to practical default 1.20x
    const speed: VoiceSpeed =
      Number.isFinite(numericSpeed) && numericSpeed >= 1
        ? normalizeVoiceSpeed(numericSpeed)
        : 1.2;
    const normalized: VoiceSettings = { speed, thaiMode: 'OFFLINE_MP3' };
    if (parsed.speed !== speed || parsed.thaiMode !== 'OFFLINE_MP3') {
      saveVoiceSettings(normalized);
    }
    return normalized;
  } catch {
    return DEFAULT_VOICE_SETTINGS;
  }
}

export function saveVoiceSettings(settings: VoiceSettings) {
  try {
    localStorage.setItem(VOICE_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota errors
  }
}

let playbackSessionId = 0;
const activeAudios = new Set<HTMLAudioElement>();
let activeTimers: number[] = [];

// Dedicated Emergency Code Call audio/timer/token refs
const codeCallTimersRef: { current: number[] } = { current: [] };
const announcementTokenRef: { current: number } = { current: 0 };
const activeCodeAudios = new Set<HTMLAudioElement>();
const activeAudioContexts = new Set<AudioContext>();

function clearTimers() {
  for (const id of activeTimers) {
    window.clearTimeout(id);
  }
  activeTimers = [];
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const id = window.setTimeout(resolve, ms);
    activeTimers.push(id);
  });
}

function applyAudioSpeed(audio: HTMLAudioElement, speed: number) {
  audio.playbackRate = speed;
  audio.preservesPitch = true;
  (audio as HTMLAudioElement & { webkitPreservesPitch?: boolean }).webkitPreservesPitch = true;
}

export function updateActiveAudioSpeed(speed: VoiceSpeed) {
  for (const audio of activeAudios) {
    try {
      applyAudioSpeed(audio, speed);
    } catch {
      // ignore
    }
  }
}

export function stopCurrentAudio() {
  playbackSessionId += 1;
  clearTimers();
  for (const audio of activeAudios) {
    try {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.currentTime = 0;
      audio.src = '';
    } catch {
      // ignore
    }
  }
  activeAudios.clear();
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

/**
 * Centralized Audio & Timer Kill-Switch for Emergency CODE CALL.
 * Immediately cancels all timers, speechSynthesis, HTMLAudioElements, and siren AudioContexts.
 */
export function stopAllCodeCallAudioAndTimers() {
  announcementTokenRef.current += 1;

  for (const id of codeCallTimersRef.current) {
    window.clearTimeout(id);
  }
  codeCallTimersRef.current = [];

  for (const audio of activeCodeAudios) {
    try {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.currentTime = 0;
      audio.src = '';
    } catch {
      // ignore
    }
  }
  activeCodeAudios.clear();

  for (const ctx of activeAudioContexts) {
    try {
      ctx.close().catch(() => {});
    } catch {
      // ignore
    }
  }
  activeAudioContexts.clear();

  stopCurrentAudio();
}

/**
 * Exact Station-to-MP3 Filename Mapping:
 * - ER / ห้อง ER -> ER_ROOM.mp3
 * - Isolation / ห้องแยกโรค -> ISOLATION_ROOM.mp3
 * - Exam 1 / ห้องตรวจที่ 1 -> EXAM_01.mp3
 * - Exam 2 / ห้องตรวจที่ 2 -> EXAM_02.mp3
 * - Treatment / ห้องหัตถการ -> TREATMENT_ROOM.mp3
 * - Post-Exam / จุดหลังพบแพทย์ -> POST_EXAM.mp3
 * - Pharmacy / ห้องยา -> PHARMACY.mp3
 * - Finance / ห้องการเงิน -> FINANCE.mp3
 */
export function mapStationToAudioFile(stationInput: StationCode | string): StationAudioFile {
  const raw = String(stationInput || '').trim();
  const upper = raw.toUpperCase();

  if (upper === 'ER_ROOM' || upper === 'ER' || raw.includes('ห้อง ER') || raw.includes('อีอาร์')) {
    return 'ER_ROOM';
  }
  if (
    upper === 'ISOLATION_ROOM' ||
    upper.includes('ISOLATION') ||
    raw.includes('ห้องแยกโรค') ||
    raw.includes('แยกโรค')
  ) {
    return 'ISOLATION_ROOM';
  }
  if (
    upper === 'EXAM_01' ||
    upper === 'EXAM_ROOM_1' ||
    upper === 'EXAM 1' ||
    upper === 'EXAM ROOM 1' ||
    raw.includes('ห้องตรวจที่ 1') ||
    raw.includes('ห้องตรวจ 1')
  ) {
    return 'EXAM_01';
  }
  if (
    upper === 'EXAM_02' ||
    upper === 'EXAM_ROOM_2' ||
    upper === 'EXAM 2' ||
    upper === 'EXAM ROOM 2' ||
    raw.includes('ห้องตรวจที่ 2') ||
    raw.includes('ห้องตรวจ 2')
  ) {
    return 'EXAM_02';
  }
  if (
    upper === 'TREATMENT_ROOM' ||
    upper.includes('TREATMENT') ||
    raw.includes('ห้องหัตถการ') ||
    raw.includes('หัตถการ')
  ) {
    return 'TREATMENT_ROOM';
  }
  if (
    upper === 'POST_EXAM' ||
    upper.includes('POST-EXAM') ||
    upper.includes('POST EXAM') ||
    raw.includes('จุดหลังพบแพทย์') ||
    raw.includes('หลังพบแพทย์')
  ) {
    return 'POST_EXAM';
  }
  if (upper === 'PHARMACY' || upper.includes('PHARM') || raw.includes('ห้องยา')) {
    return 'PHARMACY';
  }
  if (
    upper === 'FINANCE' ||
    upper.includes('FIN') ||
    raw.includes('ห้องการเงิน') ||
    raw.includes('การเงิน')
  ) {
    return 'FINANCE';
  }

  return 'EXAM_01';
}

function getBaseUrl(): string {
  const base = import.meta.env.BASE_URL || '/';
  return base.endsWith('/') ? base : `${base}/`;
}

export function buildBilingualAudioPlaylist(
  queueNumber: string,
  stationCode: StationCode | string
): {
  stationFile: StationAudioFile;
  thaiClips: string[];
  englishClips: string[];
} {
  const base = getBaseUrl();
  const stationFile = mapStationToAudioFile(stationCode);
  const chars = String(queueNumber || '')
    .trim()
    .toUpperCase()
    .split('')
    .filter((ch) => /^[A-Z0-9]$/.test(ch));

  const thaiClips = [
    `${base}audio/th/invite.mp3`,
    ...chars.map((ch) => `${base}audio/th/${ch}.mp3`),
    `${base}audio/th/${stationFile}.mp3`,
  ];

  const englishClips = [
    `${base}audio/en/invite.mp3`,
    ...chars.map((ch) => `${base}audio/en/${ch}.mp3`),
    `${base}audio/en/${stationFile}.mp3`,
  ];

  return { stationFile, thaiClips, englishClips };
}

function playTone(
  freq: number,
  duration: number,
  startTimeOffset = 0,
  type: OscillatorType = 'sine',
  gainLevel = 0.18
) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    activeAudioContexts.add(ctx);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + startTimeOffset);
    gain.gain.setValueAtTime(0.001, ctx.currentTime + startTimeOffset);
    gain.gain.exponentialRampToValueAtTime(gainLevel, ctx.currentTime + startTimeOffset + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startTimeOffset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + startTimeOffset);
    osc.stop(ctx.currentTime + startTimeOffset + duration + 0.05);

    const closeTimer = window.setTimeout(() => {
      activeAudioContexts.delete(ctx);
      ctx.close().catch(() => {});
    }, (startTimeOffset + duration + 0.2) * 1000);
    codeCallTimersRef.current.push(closeTimer);
  } catch {
    // Ignore audio context autoplay restrictions if user hasn't interacted yet
  }
}

export function playCallChime() {
  playTone(659.25, 0.22, 0, 'sine', 0.15);
  playTone(880.0, 0.32, 0.18, 'sine', 0.18);
}

export function playCodeCallAlert() {
  for (let i = 0; i < 3; i++) {
    const offset = i * 0.55;
    playTone(920, 0.22, offset, 'sawtooth', 0.14);
    playTone(680, 0.22, offset + 0.25, 'sawtooth', 0.14);
  }
}

function createConfiguredAudio(url: string, speed: number): HTMLAudioElement {
  const audio = new Audio(url);
  audio.preload = 'auto';
  applyAudioSpeed(audio, speed);
  return audio;
}

function preloadAudioSequence(urls: string[], speed: number): Promise<HTMLAudioElement[]> {
  const elements = urls.map((url) => {
    const audio = createConfiguredAudio(url, speed);
    try {
      audio.load();
    } catch {
      // ignore load errors
    }
    return audio;
  });

  if (elements.length === 0) {
    return Promise.resolve(elements);
  }

  return new Promise((resolve) => {
    let settled = false;
    let remaining = elements.length;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve(elements);
    };

    const timeoutId = window.setTimeout(finish, 350);
    activeTimers.push(timeoutId);

    for (const audio of elements) {
      if (audio.readyState >= 3) {
        remaining -= 1;
        if (remaining <= 0) {
          window.clearTimeout(timeoutId);
          finish();
        }
        continue;
      }

      const markReady = () => {
        remaining -= 1;
        if (remaining <= 0) {
          window.clearTimeout(timeoutId);
          finish();
        }
      };

      audio.addEventListener('canplaythrough', markReady, { once: true });
      audio.addEventListener('loadedmetadata', markReady, { once: true });
      audio.addEventListener('error', markReady, { once: true });
    }
  });
}

function playSingleMp3Clip(
  url: string,
  preloadedAudio: HTMLAudioElement | undefined,
  sessionId: number,
  speed: number,
  allowEarlyOverlap: boolean
): Promise<void> {
  return new Promise((resolve) => {
    if (sessionId !== playbackSessionId) {
      resolve();
      return;
    }

    const audio = preloadedAudio ?? createConfiguredAudio(url, speed);
    applyAudioSpeed(audio, speed);
    activeAudios.add(audio);

    console.log('[SMART Q P Audio] Playing:', url, `rate=${speed}`);

    let advancedNext = false;
    let overlapTimerId: number | null = null;

    const clearOverlapTimer = () => {
      if (overlapTimerId !== null) {
        window.clearTimeout(overlapTimerId);
        overlapTimerId = null;
      }
    };

    const advanceNext = () => {
      if (advancedNext) return;
      advancedNext = true;
      clearOverlapTimer();
      resolve();
    };

    const cleanupAudio = () => {
      clearOverlapTimer();
      audio.onended = null;
      audio.onerror = null;
      activeAudios.delete(audio);
      advanceNext();
    };

    const armEarlyOverlap = () => {
      if (!allowEarlyOverlap || advancedNext || overlapTimerId !== null) return;
      if (!Number.isFinite(audio.duration) || audio.duration <= 0.35) return;

      const currentRate = audio.playbackRate > 0 ? audio.playbackRate : speed;
      const remainingWallMs = ((audio.duration - audio.currentTime) / currentRate) * 1000;
      const triggerMs = Math.max(40, remainingWallMs - 130);

      overlapTimerId = window.setTimeout(() => {
        overlapTimerId = null;
        if (sessionId === playbackSessionId) {
          advanceNext();
        }
      }, triggerMs);
      activeTimers.push(overlapTimerId);
    };

    audio.onended = () => {
      cleanupAudio();
    };

    audio.onerror = () => {
      const mediaErr = audio.error
        ? `code=${audio.error.code} (${audio.error.message || 'load/decode error'})`
        : 'HTTP 404 or unsupported audio';
      console.error('[SMART Q P Audio] Failed to play MP3:', url, mediaErr);
      cleanupAudio();
    };

    if (audio.readyState >= 1) {
      armEarlyOverlap();
    } else {
      audio.addEventListener('loadedmetadata', armEarlyOverlap, { once: true });
    }

    audio.play().catch((err) => {
      console.error('[SMART Q P Audio] Audio play() rejected:', url, err);
      cleanupAudio();
    });
  });
}

export async function playAudioSequence(
  urls: string[],
  sessionId: number,
  speed: number,
  preloadedElements?: HTMLAudioElement[]
): Promise<void> {
  for (let i = 0; i < urls.length; i++) {
    if (sessionId !== playbackSessionId) return;
    const isLastClip = i === urls.length - 1;
    await playSingleMp3Clip(
      urls[i],
      preloadedElements?.[i],
      sessionId,
      speed,
      !isLastClip
    );
  }
}

export interface BilingualSpeechCallbacks {
  onStart?: () => void;
  onEnd?: () => void;
}

/**
 * Sequential Local Female MP3 Announcement Engine:
 * - Preloads all clips for zero inter-word load delay
 * - 0ms gap + 130ms trailing-silence overlap between same-language clips
 * - 300ms pause between Thai and English sequences
 * - Uses currentSpeed directly as playbackRate with preservesPitch = true
 */
export async function announceBilingualQueue(
  queueNumber: string,
  stationCode: StationCode | string,
  callbacks?: BilingualSpeechCallbacks
): Promise<void> {
  stopCurrentAudio();
  const mySession = playbackSessionId;
  callbacks?.onStart?.();

  const { speed } = getVoiceSettings();
  const { stationFile, thaiClips, englishClips } = buildBilingualAudioPlaylist(
    queueNumber,
    stationCode
  );

  console.log('[SMART Q P Audio] Starting bilingual MP3 playback:', {
    queueNumber,
    stationCode,
    mappedStationFile: `${stationFile}.mp3`,
    playbackRate: speed,
    thaiClips,
    englishClips,
  });

  try {
    const allUrls = [...thaiClips, ...englishClips];
    const preloadPromise = preloadAudioSequence(allUrls, speed);

    playCallChime();
    const [preloadedAll] = await Promise.all([preloadPromise, delay(380)]);
    if (mySession !== playbackSessionId) return;

    const preloadedThai = preloadedAll.slice(0, thaiClips.length);
    const preloadedEnglish = preloadedAll.slice(thaiClips.length);

    await playAudioSequence(thaiClips, mySession, speed, preloadedThai);
    if (mySession !== playbackSessionId) return;

    await delay(300);
    if (mySession !== playbackSessionId) return;

    await playAudioSequence(englishClips, mySession, speed, preloadedEnglish);
  } finally {
    if (mySession === playbackSessionId) {
      callbacks?.onEnd?.();
    }
  }
}

export function announceQueueCall(
  queueNumber: string,
  roomCode: StationCode | string,
  callbacks?: BilingualSpeechCallbacks
) {
  void announceBilingualQueue(queueNumber, roomCode, callbacks);
}

// ============================================================================
// DEDICATED EMERGENCY CODE CALL ENGINE (Strict Female Voice + Slow 4-Chunk)
// ============================================================================

function codeCallDelay(ms: number, token: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (token !== announcementTokenRef.current) {
      resolve(false);
      return;
    }
    const id = window.setTimeout(() => {
      resolve(token === announcementTokenRef.current);
    }, ms);
    codeCallTimersRef.current.push(id);
  });
}

function waitForVoices(timeoutMs = 1200): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return Promise.resolve([]);
  }
  const existing = window.speechSynthesis.getVoices();
  if (existing.length > 0) {
    return Promise.resolve(existing);
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.onvoiceschanged = null;
      resolve(window.speechSynthesis.getVoices());
    };
    window.speechSynthesis.onvoiceschanged = finish;
    const id = window.setTimeout(finish, timeoutMs);
    codeCallTimersRef.current.push(id);
  });
}

const MALE_THAI_EXCLUDE_RE = /Pattara|Niwat|Male/i;
const FEMALE_THAI_PRIORITY_RE = /Premwadee|Kanya|Narisa|Google ภาษาไทย|Thai.*Female/i;

const MALE_EN_EXCLUDE_RE = /David|Mark|Guy|Male/i;
const FEMALE_EN_PRIORITY_RE = /Jenny|Aria|Zira|Samantha|Google US English|Female/i;

function selectStrictFemaleThaiVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const thVoices = voices.filter(
    (v) =>
      (v.lang.toLowerCase().startsWith('th') || v.name.includes('ภาษาไทย')) &&
      !MALE_THAI_EXCLUDE_RE.test(v.name)
  );
  const preferred = thVoices.find((v) => FEMALE_THAI_PRIORITY_RE.test(v.name));
  if (preferred) return preferred;
  return thVoices[0] ?? null;
}

function selectStrictFemaleEnglishVoice(
  voices: SpeechSynthesisVoice[]
): SpeechSynthesisVoice | null {
  const enVoices = voices.filter(
    (v) => v.lang.toLowerCase().startsWith('en') && !MALE_EN_EXCLUDE_RE.test(v.name)
  );
  const preferred = enVoices.find((v) => FEMALE_EN_PRIORITY_RE.test(v.name));
  if (preferred) return preferred;
  return enVoices.find((v) => v.lang.toLowerCase().startsWith('en-us')) ?? enVoices[0] ?? null;
}

function getEmergencyCodeSpeechMeta(codeType: EmergencyCodeType | string): {
  spokenTh: string;
  spokenEn: string;
  fileSlug: string;
} {
  const upper = String(codeType || '').toUpperCase();
  if (upper.includes('BLUE')) {
    return { spokenTh: 'โค้ดบลู', spokenEn: 'Code Blue', fileSlug: 'CODE_BLUE' };
  }
  if (upper.includes('RED')) {
    return { spokenTh: 'โค้ดเรด', spokenEn: 'Code Red', fileSlug: 'CODE_RED' };
  }
  if (upper.includes('PINK')) {
    return { spokenTh: 'โค้ดพิงค์', spokenEn: 'Code Pink', fileSlug: 'CODE_PINK' };
  }
  if (upper.includes('GREY') || upper.includes('WHITE')) {
    return { spokenTh: 'โค้ดเกรย์', spokenEn: 'Code Grey', fileSlug: 'CODE_GREY' };
  }
  if (upper.includes('BLACK')) {
    return { spokenTh: 'โค้ดแบล็ค', spokenEn: 'Code Black', fileSlug: 'CODE_BLACK' };
  }
  if (upper.includes('ORANGE')) {
    return { spokenTh: 'โค้ดออเรนจ์', spokenEn: 'Code Orange', fileSlug: 'CODE_ORANGE' };
  }
  if (upper.includes('YELLOW')) {
    return { spokenTh: 'โค้ดเยลโล่', spokenEn: 'Code Yellow', fileSlug: 'CODE_YELLOW' };
  }
  if (upper.includes('GREEN')) {
    return { spokenTh: 'โค้ดกรีน', spokenEn: 'Code Green', fileSlug: 'CODE_GREEN' };
  }
  return { spokenTh: String(codeType), spokenEn: String(codeType), fileSlug: 'CODE_CALL' };
}

function getStationSpeechLabels(
  stationInput: StationCode | string,
  fallbackTh?: string
): { stationCode: StationCode; th: string; en: string } {
  const mappedCode =
    stationInput in STATION_MAP
      ? (stationInput as StationCode)
      : (mapStationToAudioFile(stationInput) as StationCode);
  const st = STATION_MAP[mappedCode];
  return {
    stationCode: mappedCode,
    th: fallbackTh || st?.name_th || String(stationInput),
    en: st?.name_en || String(stationInput),
  };
}

async function hasValidAudioFile(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: 'HEAD' });
    if (!res.ok) return false;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    const len = Number(res.headers.get('content-length') || '1');
    return ct.startsWith('audio/') && len > 0;
  } catch {
    return false;
  }
}

function playCodeMp3Clip(url: string, token: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (token !== announcementTokenRef.current) {
      resolve(false);
      return;
    }

    const audio = createConfiguredAudio(url, 0.9);
    activeCodeAudios.add(audio);

    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      audio.onended = null;
      audio.onerror = null;
      activeCodeAudios.delete(audio);
      resolve(ok && token === announcementTokenRef.current);
    };

    audio.onended = () => finish(true);
    audio.onerror = () => finish(false);
    audio.play().catch(() => finish(false));
  });
}

function speakFemaleChunk(params: {
  text: string;
  lang: 'th-TH' | 'en-US';
  rate: number;
  voice: SpeechSynthesisVoice | null;
  token: number;
}): Promise<boolean> {
  return new Promise((resolve) => {
    if (
      params.token !== announcementTokenRef.current ||
      typeof window === 'undefined' ||
      !('speechSynthesis' in window)
    ) {
      resolve(false);
      return;
    }

    const utt = new SpeechSynthesisUtterance(params.text);
    utt.lang = params.lang;
    utt.rate = params.rate;
    utt.pitch = 1.08;
    if (params.voice) {
      utt.voice = params.voice;
    }

    let settled = false;
    let fallbackId = 0;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(fallbackId);
      utt.onend = null;
      utt.onerror = null;
      resolve(params.token === announcementTokenRef.current);
    };

    utt.onend = finish;
    utt.onerror = finish;

    fallbackId = window.setTimeout(finish, 5500);
    codeCallTimersRef.current.push(fallbackId);

    window.speechSynthesis.speak(utt);
  });
}

export async function announceEmergencyCodeCall(
  codeOrLog: SqpCodeCallLog | EmergencyCodeType | string,
  stationName?: string,
  stationCodeOverride?: StationCode
): Promise<void> {
  stopAllCodeCallAudioAndTimers();
  const myToken = announcementTokenRef.current;

  const isLogObject = typeof codeOrLog === 'object' && codeOrLog !== null;
  const codeType = isLogObject ? codeOrLog.code_type : codeOrLog;
  const rawStationInput = isLogObject
    ? codeOrLog.station_code
    : stationCodeOverride ?? stationName ?? 'TRIAGE_GATE';
  const rawStationTh = isLogObject ? codeOrLog.station_name_th : stationName;

  const { spokenTh, spokenEn, fileSlug } = getEmergencyCodeSpeechMeta(codeType);
  const stationLabels = getStationSpeechLabels(rawStationInput, rawStationTh);
  const stationAudioSlug =
    stationLabels.stationCode === 'TRIAGE_GATE'
      ? 'TRIAGE_GATE'
      : mapStationToAudioFile(stationLabels.stationCode);

  // 1. Siren / emergency alert chime
  playCodeCallAlert();
  if (!(await codeCallDelay(650, myToken))) return;

  const base = getBaseUrl();
  const thCodeUrl = `${base}audio/th/${fileSlug}.mp3`;
  const thLocUrl = `${base}audio/th/AT_${stationAudioSlug}.mp3`;
  const enCodeUrl = `${base}audio/en/${fileSlug}.mp3`;
  const enLocUrl = `${base}audio/en/AT_${stationAudioSlug}.mp3`;

  const [hasThCode, hasThLoc, hasEnCode, hasEnLoc, voices] = await Promise.all([
    hasValidAudioFile(thCodeUrl),
    hasValidAudioFile(thLocUrl),
    hasValidAudioFile(enCodeUrl),
    hasValidAudioFile(enLocUrl),
    waitForVoices(),
  ]);

  if (myToken !== announcementTokenRef.current) return;

  const femaleThaiVoice = selectStrictFemaleThaiVoice(voices);
  const femaleEnglishVoice = selectStrictFemaleEnglishVoice(voices);

  // 2. Thai Half (Chunk 1 -> 400ms pause -> Chunk 2)
  if (hasThCode && hasThLoc) {
    if (!(await playCodeMp3Clip(thCodeUrl, myToken))) return;
    if (!(await codeCallDelay(400, myToken))) return;
    if (!(await playCodeMp3Clip(thLocUrl, myToken))) return;
  } else {
    if (
      !(await speakFemaleChunk({
        text: `ประกาศเหตุฉุกเฉิน... ${spokenTh}`,
        lang: 'th-TH',
        rate: 0.85,
        voice: femaleThaiVoice,
        token: myToken,
      }))
    ) {
      return;
    }
    if (!(await codeCallDelay(400, myToken))) return;
    if (
      !(await speakFemaleChunk({
        text: `ที่... ${stationLabels.th} ค่ะ`,
        lang: 'th-TH',
        rate: 0.85,
        voice: femaleThaiVoice,
        token: myToken,
      }))
    ) {
      return;
    }
  }

  // 3. Mandatory 650ms pause between Thai and English
  if (!(await codeCallDelay(650, myToken))) return;

  // 4. English Half (Chunk 3 -> 400ms pause -> Chunk 4)
  if (hasEnCode && hasEnLoc) {
    if (!(await playCodeMp3Clip(enCodeUrl, myToken))) return;
    if (!(await codeCallDelay(400, myToken))) return;
    await playCodeMp3Clip(enLocUrl, myToken);
  } else {
    if (
      !(await speakFemaleChunk({
        text: `Attention all staff... Emergency ${spokenEn}.`,
        lang: 'en-US',
        rate: 0.88,
        voice: femaleEnglishVoice,
        token: myToken,
      }))
    ) {
      return;
    }
    if (!(await codeCallDelay(400, myToken))) return;
    await speakFemaleChunk({
      text: `at ${stationLabels.en}.`,
      lang: 'en-US',
      rate: 0.88,
      voice: femaleEnglishVoice,
      token: myToken,
    });
  }
}

export const announceEmergencyCode = announceEmergencyCodeCall;
