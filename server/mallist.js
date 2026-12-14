// Changes the logged-in person's own MyAnimeList entry (status / score).
// POST /api/mallist { id, status?, score?, onlyIfMissing? }
import { STATUSES } from '../shared/schema.js';
import { json, sameSite } from './http.js';
import { cookie, currentUser, readCookie, sign, verify } from './session.js';

const API = 'https://api.myanimelist.net/v2/anime';
const EXPIRED = 'Your MyAnimeList login expired. Log out and log in again.';

async function refresh(tok, env, fetchImpl) {
  const res = await fetchImpl('https://myanimelist.net/v1/oauth2/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.MAL_CLIENT_ID, client_secret: env.MAL_CLIENT_SECRET, grant_type: 'refresh_token', refresh_token: tok.refresh }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  const d = await res.json();
  return { access: d.access_token, refresh: d.refresh_token ?? tok.refresh, expires: Date.now() + d.expires_in * 1000, exp: tok.exp };
}

export async function mallist(request, env, fetchImpl = fetch) {
  if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  if (!sameSite(request)) return json({ error: 'cross-site request refused' }, 403);
  if (!currentUser(request, env)) return json({ error: 'not logged in' }, 401);
  if (!env.MAL_CLIENT_ID || !env.MAL_CLIENT_SECRET) return json({ error: 'login is not configured on this server' }, 503);
  let tok = verify(readCookie(request, 'mal_tok'), env.SESSION_SECRET);
  if (!tok) return json({ error: EXPIRED }, 401);

  let body;
  try { body = await request.json(); } catch { return json({ error: 'invalid JSON' }, 400); }
  const { id, status, score, onlyIfMissing } = body ?? {};
  if (typeof id !== 'string' || !/^\d{1,8}$/.test(id)) return json({ error: 'bad id' }, 400);
  if (status !== undefined && !STATUSES.includes(status)) return json({ error: 'bad status' }, 400);
  if (score !== undefined && !(Number.isInteger(score) && score >= 0 && score <= 10)) return json({ error: 'bad score' }, 400);
  if (status === undefined && score === undefined) return json({ error: 'nothing to change' }, 400);

  let renewed = false;
  // MAL may rotate the refresh token, so new tokens are sent back even when the change itself fails.
  const reply = (data, code = 200) => json(data, code, renewed
    ? { 'set-cookie': cookie('mal_tok', sign(tok, env.SESSION_SECRET), Math.max(0, Math.floor((tok.exp - Date.now()) / 1000))) }
    : {});
  const renew = async () => {
    const next = await refresh(tok, env, fetchImpl);
    if (next) { tok = next; renewed = true; }
    return !!next;
  };
  const call = async (url, init = {}) => {
    const send = () => fetchImpl(url, { ...init, headers: { ...init.headers, authorization: `Bearer ${tok.access}` }, signal: AbortSignal.timeout(8000) });
    const res = await send();
    if (res.status !== 401 || renewed) return res;
    return (await renew()) ? send() : res;
  };

  try {
    if (tok.expires < Date.now() + 60000 && !(await renew())) return reply({ error: EXPIRED }, 401);
    if (onlyIfMissing) {
      // Adding a show must never overwrite what is already on the person's list.
      const res = await call(`${API}/${id}?fields=my_list_status`);
      if (res.status === 401) return reply({ error: EXPIRED }, 401);
      if (!res.ok) return reply({ error: `MyAnimeList error ${res.status}` }, 502);
      const current = (await res.json()).my_list_status;
      if (current?.status) return reply({ status: current.status, score: current.score ?? 0, existing: true });
    }
    const form = new URLSearchParams();
    if (status !== undefined) form.set('status', status);
    if (score !== undefined) form.set('score', String(score));
    const res = await call(`${API}/${id}/my_list_status`, { method: 'PATCH', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: form });
    if (res.status === 401) return reply({ error: EXPIRED }, 401);
    if (!res.ok) return reply({ error: `MyAnimeList refused the change (${res.status})` }, 502);
    const saved = await res.json();
    return reply({ status: saved.status, score: saved.score ?? 0 });
  } catch {
    return reply({ error: 'could not reach MyAnimeList' }, 502);
  }
}
