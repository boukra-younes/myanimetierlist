// Signed (HMAC-SHA256) cookies.
import { createHmac, timingSafeEqual } from 'node:crypto';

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
