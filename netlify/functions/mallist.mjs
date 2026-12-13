// Netlify Function: updates the logged-in person's own MyAnimeList list (status / score).
// POST /api/mallist  { id, status?: "watching|completed|on_hold|dropped|plan_to_watch", score?: 0-10 }
import { readSession, readTokens, makeTokens } from "../lib/session.mjs";

const env = (k) => globalThis.Netlify?.env?.get?.(k) || process.env[k] || "";
const STATUSES = ["watching", "completed", "on_hold", "dropped", "plan_to_watch"];
const reply = (body, status = 200, cookies = []) => {
  const h = new Headers({ "Cache-Control": "no-store" });
  cookies.forEach((c) => h.append("Set-Cookie", c));
  return Response.json(body, { status, headers: h });
};

async function refresh(tok) {
  const r = await fetch("https://myanimelist.net/v1/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env("MAL_CLIENT_ID"), client_secret: env("MAL_CLIENT_SECRET"), grant_type: "refresh_token", refresh_token: tok.r }),
  });
  if (!r.ok) return null;
  const d = await r.json();
  return { a: d.access_token, r: d.refresh_token || tok.r, exp: Date.now() + (d.expires_in || 3600) * 1000 - 60000 };
}

export default async (req) => {
  if (req.method !== "POST") return reply({ error: "POST only" }, 405);
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) return reply({ error: "cross-site request refused" }, 403);
  if (!readSession(req)) return reply({ error: "not logged in" }, 401);
  let tok = readTokens(req);
  if (!tok) return reply({ error: "Log out and log in again to allow list changes" }, 401);
  let body;
  try { body = await req.json(); } catch { return reply({ error: "bad request" }, 400); }
  const id = String(body.id || "");
  if (!/^\d{1,8}$/.test(id)) return reply({ error: "bad id" }, 400);
  const form = new URLSearchParams();
  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status)) return reply({ error: "bad status" }, 400);
    form.set("status", body.status);
  }
  if (body.score !== undefined) {
    const n = Number(body.score);
    if (!Number.isInteger(n) || n < 0 || n > 10) return reply({ error: "bad score" }, 400);
    form.set("score", String(n));
  }
  if (!form.size) return reply({ error: "nothing to change" }, 400);

  const cookies = [];
  if (tok.exp < Date.now()) {
    const t = await refresh(tok);
    if (!t) return reply({ error: "Your MAL login expired. Log in again." }, 401);
    tok = t; cookies.push(makeTokens(t));
  }
  const call = (t) => fetch(`https://api.myanimelist.net/v2/anime/${id}/my_list_status`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${t.a}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
  });
  let r = await call(tok);
  if (r.status === 401) {
    const t = await refresh(tok);
    if (!t) return reply({ error: "Your MAL login expired. Log in again." }, 401, cookies);
    cookies.push(makeTokens(t));
    r = await call(t);
  }
  if (!r.ok) return reply({ error: `MyAnimeList refused the change (HTTP ${r.status})` }, 502, cookies);
  return reply(await r.json(), 200, cookies);
};

export const config = { path: "/api/mallist" };
