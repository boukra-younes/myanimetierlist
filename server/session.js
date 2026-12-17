// Signed (HMAC-SHA256) cookies, and sealed (AES-256-GCM) values that must not be readable on their way.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const mac = (data, secret) => createHmac('sha256', secret).update(data).digest('base64url');

export function sign(payload, secret) {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${data}.${mac(data, secret)}`;
}

export function verify(token, secret, now = Date.now()) {
  if (!token || !secret) return null;
  const [data, sig] = token.split('.');
  if (!data || !sig) return null;
  const a = Buffer.from(sig), b = Buffer.from(mac(data, secret));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(data, 'base64url'));
    return payload.exp > now ? payload : null;
  } catch { return null; }
}

const sealKey = (secret) => createHash('sha256').update(`sealed:${secret}`).digest();

/** Encrypts and signs `payload` (which needs an `exp`): only the server can read it or make one. */
export function seal(payload, secret) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', sealKey(secret), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(payload)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}

export function unseal(token, secret, now = Date.now()) {
  if (typeof token !== 'string' || !secret) return null;
  try {
    const raw = Buffer.from(token, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', sealKey(secret), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const payload = JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]));
    return payload.exp > now ? payload : null;
  } catch { return null; }
}

export function readCookie(request, name) {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

export const cookie = (name, value, maxAge) => `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;

/** Other cookies are signed with the same secret, so a session must also name a real MAL account. */
export function currentUser(request, env) {
  const user = verify(readCookie(request, 'session'), env.SESSION_SECRET);
  return Number.isInteger(user?.id) && user.id > 0 ? user : null;
}
