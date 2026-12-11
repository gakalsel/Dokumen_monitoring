import { cookies } from "next/headers";

export const SESSION_COOKIE = "sirdok_session";
const LEGACY_COOKIE = "nrp";

function secret(): Uint8Array | null {
  const s = process.env.SESSION_SECRET;
  if (!s) return null;
  return new TextEncoder().encode(s);
}

function toArrayBuffer(u8: Uint8Array): ArrayBuffer {
  const ab = new ArrayBuffer(u8.byteLength);
  new Uint8Array(ab).set(u8);
  return ab;
}

async function hmacHex(data: string, keyBytes: Uint8Array): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(keyBytes),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    toArrayBuffer(new TextEncoder().encode(data))
  );
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Buat nilai cookie session: `<nrp>.<hmac>` — tanpa secret, tidak bisa dipalsukan. */
export async function signSession(nrp: string): Promise<string | null> {
  const key = secret();
  if (!key) return null;
  return `${nrp}.${await hmacHex(nrp, key)}`;
}

/** Verifikasi cookie session. Return NRP jika valid, null jika tidak. Fail-closed. */
export async function verifySession(value: string | undefined): Promise<string | null> {
  const key = secret();
  if (!key || !value) return null;
  const i = value.lastIndexOf(".");
  if (i <= 0) return null;
  const nrp = value.slice(0, i);
  const sig = value.slice(i + 1);
  if (!nrp || sig.length !== 64) return null;
  const expected = await hmacHex(nrp, key);
  if (sig.length !== expected.length) return null;
  let diff = 0;
  for (let j = 0; j < sig.length; j++) diff |= sig.charCodeAt(j) ^ expected.charCodeAt(j);
  return diff === 0 ? nrp : null;
}

/** Ambil NRP dari cookie session pada request ini (Route Handler / Server). */
export async function getSessionNrp(): Promise<string | null> {
  const store = await cookies();
  return verifySession(store.get(SESSION_COOKIE)?.value);
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
  };
}

export { LEGACY_COOKIE };
