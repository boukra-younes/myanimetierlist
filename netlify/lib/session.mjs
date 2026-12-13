// Signed login cookie helpers shared by the functions (not a function itself).
import { createHmac, timingSafeEqual } from "node:crypto";

const DAYS = 30;
const secret = () => globalThis.Netlify?.env?.get?.("SESSION_SECRET") || process.env.SESSION_SECRET || "";

export function cookie(name, value, maxAgeSeconds) {
  return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

export function readCookies(req) {
  const out = {};
  (req.headers.get("cookie") || "").split(";").forEach((part) => {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  });
  return out;
}

const sign = (data) => createHmac("sha256", secret()).update(data).digest("base64url");

export function makeSession({ id, name, picture }) {
  const payload = Buffer.from(JSON.stringify({ id, name, picture, exp: Date.now() + DAYS * 864e5 })).toString("base64url");
  return cookie("session", `${payload}.${sign(payload)}`, DAYS * 86400);
}

export function readSession(req) {
  if (!secret()) return null;
  const raw = readCookies(req).session || "";
  const [payload, sig] = raw.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const s = JSON.parse(Buffer.from(payload, "base64url").toString());
    return s.exp > Date.now() && s.id ? s : null;
  } catch {
    return null;
  }
}

// MAL access/refresh tokens, kept in their own HttpOnly signed cookie so the browser never sees them in JS.
export function makeTokens(t) {
  const payload = Buffer.from(JSON.stringify(t)).toString("base64url");
  return cookie("mal_tok", `${payload}.${sign(payload)}`, DAYS * 86400);
}

export function readTokens(req) {
  if (!secret()) return null;
  const [payload, sig] = (readCookies(req).mal_tok || "").split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try { return JSON.parse(Buffer.from(payload, "base64url").toString()); } catch { return null; }
}

/** State-changing requests must come from this site. Browsers always send Origin on PUT/POST; without it, trust only same-origin fetch metadata. */
export function sameSite(req) {
  const origin = req.headers.get("origin");
  if (origin) return origin === new URL(req.url).origin;
  const fetchSite = req.headers.get("sec-fetch-site");
  return !fetchSite || fetchSite === "same-origin" || fetchSite === "none";
}
