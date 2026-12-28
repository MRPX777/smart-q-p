import { isSupabaseConfigured, supabase } from './supabaseClient';
import type { SqpStaffRole } from '../types/sqp';

const LOCAL_STAFF_KEY = 'sqp_demo_staff_roles_v1';
const LOCAL_PASSKEY_KEY = 'sqp_demo_passkeys_v1';

export interface StoredPasskey {
  credentialId: string;
  userId: string;
  username: string;
  fullName: string;
  deviceLabel: string;
  createdAt: string;
}

export function isWebAuthnSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.credentials)
  );
}

function randomChallenge(length = 32): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(length));
  crypto.getRandomValues(bytes);
  return bytes;
}

function bufferToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBuffer(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
  const binary = atob(base64 + pad);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function readLocalStaffRoles(): SqpStaffRole[] {
  try {
    const raw = localStorage.getItem(LOCAL_STAFF_KEY);
    return raw ? (JSON.parse(raw) as SqpStaffRole[]) : [];
  } catch {
    return [];
  }
}

export function getRegisteredPasskeys(): StoredPasskey[] {
  try {
    const raw = localStorage.getItem(LOCAL_PASSKEY_KEY);
    return raw ? (JSON.parse(raw) as StoredPasskey[]) : [];
  } catch {
    return [];
  }
}

function saveRegisteredPasskeys(list: StoredPasskey[]) {
  try {
    localStorage.setItem(LOCAL_PASSKEY_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
}

export async function lookupStaffByUserId(userId: string): Promise<SqpStaffRole | null> {
  if (isSupabaseConfigured && supabase) {
    const { data } = await supabase
      .from('sqp_staff_roles')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
    return (data as SqpStaffRole | null) ?? null;
  }
  return readLocalStaffRoles().find((s) => s.user_id === userId) ?? null;
}

export async function lookupStaffByUsername(username: string): Promise<SqpStaffRole | null> {
  if (isSupabaseConfigured && supabase) {
    const { data } = await supabase
      .from('sqp_staff_roles')
      .select('*')
      .eq('username', username)
      .maybeSingle();
    return (data as SqpStaffRole | null) ?? null;
  }
  return readLocalStaffRoles().find((s) => s.username === username) ?? null;
}

export async function registerDevicePasskey(params: {
  userId?: string | null;
  username: string;
  fullName: string;
}): Promise<{ ok: boolean; passkey?: StoredPasskey; error?: string }> {
  if (!isWebAuthnSupported()) {
    return {
      ok: false,
      error: 'เบราว์เซอร์นี้ไม่รองรับ WebAuthn / Passkey',
    };
  }

  try {
    const userIdStr = params.userId || `local-${params.username}`;
    const userIdBytes = new TextEncoder().encode(userIdStr);

    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: randomChallenge(),
        rp: {
          name: 'SMART Q P — Rayong PAO Hospital',
          id: window.location.hostname,
        },
        user: {
          id: userIdBytes,
          name: params.username,
          displayName: params.fullName,
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          residentKey: 'preferred',
          userVerification: 'preferred',
        },
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!credential) {
      return { ok: false, error: 'การสร้าง Passkey ถูกยกเลิก' };
    }

    const credId = bufferToBase64Url(credential.rawId);
    const deviceLabel = navigator.userAgent.includes('Windows')
      ? 'Windows Hello / PC'
      : navigator.userAgent.includes('iPhone') || navigator.userAgent.includes('iPad')
      ? 'Apple Face ID / Touch ID'
      : 'Device Passkey';

    const newPasskey: StoredPasskey = {
      credentialId: credId,
      userId: userIdStr,
      username: params.username,
      fullName: params.fullName,
      deviceLabel,
      createdAt: new Date().toISOString(),
    };

    const existing = getRegisteredPasskeys().filter(
      (p) => p.credentialId !== credId
    );
    saveRegisteredPasskeys([newPasskey, ...existing]);

    // Also mark passkey/face_enabled in sqp_staff_roles when Supabase is connected
    if (isSupabaseConfigured && supabase && params.userId) {
      await supabase
        .from('sqp_staff_roles')
        .update({ face_enabled: true })
        .eq('user_id', params.userId);
    }

    return { ok: true, passkey: newPasskey };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'ไม่สามารถผูก Passkey ได้ (ผู้ใช้อาจยกเลิกการทำงาน)',
    };
  }
}

export function removeAllLocalPasskeysForUser(username: string, userId?: string | null) {
  const next = getRegisteredPasskeys().filter(
    (p) => p.username !== username && (!userId || p.userId !== userId)
  );
  saveRegisteredPasskeys(next);
}

export async function signInWithPasskey(): Promise<{
  ok: boolean;
  userId?: string;
  username?: string;
  fullName?: string;
  error?: string;
}> {
  if (!isWebAuthnSupported()) {
    return {
      ok: false,
      error: 'เบราว์เซอร์นี้ไม่รองรับ WebAuthn / Passkey กรุณาใช้รหัสผ่าน',
    };
  }

  // If Supabase already has an active SSO session on this browser/domain, allow WebAuthn verification to unlock it
  const stored = getRegisteredPasskeys();

  try {
    const allowCredentials: PublicKeyCredentialDescriptor[] = stored.map((p) => ({
      type: 'public-key',
      id: base64UrlToBuffer(p.credentialId),
    }));

    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge: randomChallenge(),
        rpId: window.location.hostname,
        allowCredentials: allowCredentials.length > 0 ? allowCredentials : undefined,
        userVerification: 'preferred',
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!assertion) {
      return { ok: false, error: 'การยืนยันตัวตนด้วย Passkey ถูกยกเลิก' };
    }

    const matchedCredId = bufferToBase64Url(assertion.rawId);
    const matched = stored.find((p) => p.credentialId === matchedCredId) ?? stored[0];

    if (matched) {
      return {
        ok: true,
        userId: matched.userId,
        username: matched.username,
        fullName: matched.fullName,
      };
    }

    // Fallback: check if Supabase has a shared Dashboard session
    if (isSupabaseConfigured && supabase) {
      const { data } = await supabase.auth.getSession();
      if (data.session?.user) {
        const profile = await lookupStaffByUserId(data.session.user.id);
        return {
          ok: true,
          userId: data.session.user.id,
          username: profile?.username ?? data.session.user.email ?? data.session.user.id,
          fullName:
            profile?.full_name ??
            (data.session.user.user_metadata?.full_name as string | undefined) ??
            data.session.user.email ??
            'เจ้าหน้าที่',
        };
      }
    }

    return {
      ok: false,
      error: 'ไม่พบ Passkey ที่ผูกไว้กับเครื่องนี้ กรุณาล็อกอินด้วยรหัสผ่านแล้วกด "ผูก Face ID / Passkey"',
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'การยืนยันตัวตนถูกยกเลิก หรือยังไม่ได้ผูก Passkey ในระบบ'
          : err instanceof Error
          ? err.message
          : 'ไม่สามารถเข้าสู่ระบบด้วย Passkey ได้',
    };
  }
}
