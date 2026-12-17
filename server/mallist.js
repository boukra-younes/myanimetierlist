// Changes the logged-in person's own MyAnimeList entry (status / score).
// POST /api/mallist { id, status?, score?, progress?, started?, finished?, onlyIfMissing?, remove?, everything? }
import { STATUSES } from '../shared/schema.js';
import { json, sameSite } from './http.js';
import { EXPIRED, malSession } from './maltoken.js';
import { currentUser } from './session.js';

const API = 'https://api.myanimelist.net/v2/anime';
const DATE = /^(19|20)\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export async function mallist(request, env, fetchImpl = fetch) {
  if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  if (!sameSite(request)) return json({ error: 'cross-site request refused' }, 403);
  if (!currentUser(request, env)) return json({ error: 'not logged in' }, 401);
  if (!env.MAL_CLIENT_ID || !env.MAL_CLIENT_SECRET) return json({ error: 'login is not configured on this server' }, 503);
  const mal = malSession(request, env, fetchImpl);
  if (!mal) return json({ error: EXPIRED }, 401);

  let body;
  try { body = await request.json(); } catch { return json({ error: 'invalid JSON' }, 400); }
  const { id, status, score, progress, started, finished, onlyIfMissing, remove, everything } = body ?? {};
  if (typeof id !== 'string' || !/^\d{1,8}$/.test(id)) return json({ error: 'bad id' }, 400);
  if (status !== undefined && !STATUSES.includes(status)) return json({ error: 'bad status' }, 400);
  if (score !== undefined && !(Number.isInteger(score) && score >= 0 && score <= 10)) return json({ error: 'bad score' }, 400);
  if (progress !== undefined && !(Number.isInteger(progress) && progress >= 0 && progress <= 5000)) return json({ error: 'bad episode count' }, 400);
  for (const d of [started, finished]) if (d !== undefined && !(typeof d === 'string' && DATE.test(d))) return json({ error: 'bad date' }, 400);
  if (everything !== undefined && everything !== true) return json({ error: 'bad request' }, 400);
  if (!remove && status === undefined && score === undefined && progress === undefined) return json({ error: 'nothing to change' }, 400);

  const { call, reply } = mal;

  try {
    if (mal.stale() && !(await mal.renew())) return reply({ error: EXPIRED }, 401);
    if (remove) {
      // Only a Plan to Watch entry is deleted: anything watched keeps its score and history,
      // unless the person has just confirmed removing that show (`everything`).
      const res = await call(`${API}/${id}?fields=my_list_status`);
      if (res.status === 401) return reply({ error: EXPIRED }, 401);
      if (!res.ok) return reply({ error: `MyAnimeList error ${res.status}` }, 502);
      const current = (await res.json()).my_list_status?.status;
      if (current && current !== 'plan_to_watch' && everything !== true) return reply({ kept: current });
      if (current) {
        const gone = await call(`${API}/${id}/my_list_status`, { method: 'DELETE' });
        if (gone.status === 401) return reply({ error: EXPIRED }, 401);
        if (!gone.ok && gone.status !== 404) return reply({ error: `MyAnimeList refused the change (${gone.status})` }, 502);
      }
      return reply({ removed: true });
    }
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
    if (progress !== undefined) form.set('num_watched_episodes', String(progress));
    if (started) form.set('start_date', started);
    if (finished) form.set('finish_date', finished);
    const res = await call(`${API}/${id}/my_list_status`, { method: 'PATCH', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: form });
    if (res.status === 401) return reply({ error: EXPIRED }, 401);
    if (!res.ok) return reply({ error: `MyAnimeList refused the change (${res.status})` }, 502);
    const saved = await res.json();
    return reply({ status: saved.status, score: saved.score ?? 0, progress: saved.num_episodes_watched ?? 0 });
  } catch {
    return reply({ error: 'could not reach MyAnimeList' }, 502);
  }
}
