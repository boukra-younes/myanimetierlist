// Changes the logged-in person's own MyAnimeList entry (status / score).
// POST /api/mallist { id, status?, score?, progress?, started?, finished?, onlyIfMissing?, remove?, everything? }
// With { ani: true, episodes? } the change also goes to the person's AniList. The phone widgets ask for that: the site
// itself writes to AniList from the browser. The answer's `ani`: 'ok', or 'later' when only the app can work it out.
import { STATUSES } from '../shared/schema.js';
import { json, sameSite } from './http.js';
import { anilistToken } from './accounts.js';
import { EXPIRED, malSession } from './maltoken.js';
import { currentUser } from './session.js';

const API = 'https://api.myanimelist.net/v2/anime';
const DATE = /^(19|20)\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

const TO_ANI = { watching: 'CURRENT', completed: 'COMPLETED', on_hold: 'PAUSED', dropped: 'DROPPED', plan_to_watch: 'PLANNING' };
async function anilist(query, variables, token, fetchImpl) {
  const res = await fetchImpl('https://graphql.anilist.co', {
    method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(6000),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.data) throw new Error(`AniList error ${res.status}`);
  return body.data;
}
/**
 * One change on AniList. AniList splits some shows into parts (src/lib/aniParts.js): when it counts other episodes than
 * MyAnimeList (`episodes`), it is left to the app, which knows the parts. 'ok' or 'later'.
 */
export async function toAniList({ id, status, progress, episodes, onlyIfMissing }, token, fetchImpl) {
  if (!token) return 'later';
  try {
    const { Media: m } = await anilist('query($id:Int){Media(idMal:$id,type:ANIME){id episodes mediaListEntry{status}}}', { id: Number(id) }, token, fetchImpl);
    if (!m?.id || (m.episodes && episodes && m.episodes !== episodes) || (m.episodes && progress > m.episodes)) return 'later';
    if (onlyIfMissing && m.mediaListEntry) return 'ok';
    // Going back from the last episode: AniList keeps a show completed unless told.
    const again = !status && m.mediaListEntry?.status === 'COMPLETED' && progress < m.episodes;
    await anilist('mutation($id:Int,$status:MediaListStatus,$progress:Int){SaveMediaListEntry(mediaId:$id,status:$status,progress:$progress){id}}', {
      id: m.id, ...((status || again) && { status: TO_ANI[status ?? 'watching'] }), ...(progress !== undefined && { progress }),
    }, token, fetchImpl);
    return 'ok';
  } catch { return 'later'; }
}

export async function mallist(request, env, fetchImpl = fetch, stores = null) {
  if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  if (!sameSite(request)) return json({ error: 'cross-site request refused' }, 403);
  const user = currentUser(request, env);
  if (!user) return json({ error: 'not logged in' }, 401);
  if (!env.MAL_CLIENT_ID || !env.MAL_CLIENT_SECRET) return json({ error: 'login is not configured on this server' }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'invalid JSON' }, 400); }
  const both = body?.ani === true && !!user.ani;
  const aniOnly = both && !user.mal;
  const mal = aniOnly ? null : malSession(request, env, fetchImpl);
  if (!mal && !aniOnly) return json({ error: EXPIRED }, 401);
  const { id, status, score, progress, started, finished, onlyIfMissing, remove, everything, episodes } = body ?? {};
  if (typeof id !== 'string' || !/^\d{1,8}$/.test(id)) return json({ error: 'bad id' }, 400);
  if (status !== undefined && !STATUSES.includes(status)) return json({ error: 'bad status' }, 400);
  if (score !== undefined && !(Number.isInteger(score) && score >= 0 && score <= 10)) return json({ error: 'bad score' }, 400);
  if (progress !== undefined && !(Number.isInteger(progress) && progress >= 0 && progress <= 5000)) return json({ error: 'bad episode count' }, 400);
  for (const d of [started, finished]) if (d !== undefined && !(typeof d === 'string' && DATE.test(d))) return json({ error: 'bad date' }, 400);
  if (everything !== undefined && everything !== true) return json({ error: 'bad request' }, 400);
  if (!remove && status === undefined && score === undefined && progress === undefined) return json({ error: 'nothing to change' }, 400);

  const alsoAni = async () => {
    const change = { id, status, progress, onlyIfMissing, episodes: Number.isInteger(episodes) ? episodes : 0 };
    return { ani: await toAniList(change, await anilistToken(env, stores, user).catch(() => null), fetchImpl) };
  };
  if (aniOnly) return remove ? json({ error: 'bad request' }, 400) : json(await alsoAni());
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
      if (current?.status) return reply({ status: current.status, score: current.score ?? 0, existing: true, ...(both && await alsoAni()) });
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
    return reply({ status: saved.status, score: saved.score ?? 0, progress: saved.num_episodes_watched ?? 0, ...(both && await alsoAni()) });
  } catch {
    return reply({ error: 'could not reach MyAnimeList' }, 502);
  }
}
