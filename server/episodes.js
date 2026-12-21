// Episode ratings for one MyAnimeList show and the other seasons of its series. GET /api/episodes?id=MAL_ID
// MyAnimeList scores each episode from 1 to 5 (its episode polls, read through Jikan); they are shown out of 10.
// AniList has no episode scores, so each season also carries its MyAnimeList and AniList scores out of 10.
// Everything read from Jikan is kept in the database and read again once a week; long seasons fill in over a few visits.
import { json } from './http.js';

const JIKAN = 'https://api.jikan.moe/v4';
const WEEK = 7 * 24 * 3600 * 1000;
const round1 = (n) => Math.round(n * 10) / 10;

/**
 * One step of reading a MyAnimeList entry from Jikan: its name and score first, then pages of 100 episodes.
 * `state` is { next_page, done, title, mal_score }. Returns { episodes: [{ episode, title, score }], state, failed }; never throws.
 */
export async function jikanStep(malId, state, fetchImpl, until) {
  const next = { next_page: 1, done: false, title: null, mal_score: null, ...state };
  const episodes = [];
  const get = async (path) => {
    const res = await fetchImpl(`${JIKAN}${path}`, { signal: AbortSignal.timeout(Math.max(500, Math.min(10000, until - Date.now()))) });
    if (!res.ok) throw new Error(String(res.status));
    return res.json();
  };
  try {
    if (next.next_page === 1) {
      const about = (await get(`/anime/${malId}`))?.data ?? {};
      next.title = (about.title_english || about.title || '').slice(0, 300) || null;
      next.mal_score = typeof about.score === 'number' ? about.score : null;
      await new Promise((r) => setTimeout(r, 350)); // Jikan allows about 3 requests a second
    }
    const body = await get(`/anime/${malId}/episodes?page=${next.next_page}`);
    for (const e of Array.isArray(body?.data) ? body.data : []) {
      if (!Number.isInteger(e?.mal_id)) continue;
      const title = typeof e.title === 'string' ? e.title.trim().slice(0, 300) : null;
      episodes.push({ episode: e.mal_id, title: title || null, score: typeof e.score === 'number' && e.score > 0 ? e.score : null });
    }
    if (body?.pagination?.has_next_page) next.next_page += 1; else next.done = true;
  } catch (e) { return { episodes, state: next, failed: true, reason: String(e?.message ?? e).slice(0, 120) }; }
  return { episodes, state: next };
}

/** AniList's average score of each MyAnimeList id, out of 100: Map of MAL id -> score. Any failure means none. */
export async function anilistScores(malIds, fetchImpl, until) {
  const out = new Map();
  if (!malIds.length || Date.now() >= until) return out;
  try {
    const res = await fetchImpl('https://graphql.anilist.co', {
      method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ query: 'query($ids:[Int]){Page(perPage:25){media(idMal_in:$ids,type:ANIME){idMal averageScore}}}', variables: { ids: malIds.slice(0, 25) } }),
      signal: AbortSignal.timeout(Math.max(500, Math.min(3000, until - Date.now()))),
    });
    if (!res.ok) return out;
    for (const m of (await res.json())?.data?.Page?.media ?? []) if (m.idMal && m.averageScore) out.set(m.idMal, m.averageScore);
  } catch { /* no AniList scores this time */ }
  return out;
}

export async function episodes(request, env, fetchImpl = fetch) {
  const id = new URL(request.url).searchParams.get('id') ?? '';
  if (!/^\d{1,8}$/.test(id)) return json({ error: 'bad id' }, 400);
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'ratings are not configured on this server' }, 503);
  const base = `${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1`;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const headers = { apikey: key, authorization: `Bearer ${key}` };
  const get = async (path) => {
    const res = await fetchImpl(`${base}/${path}`, { headers, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(String(res.status));
    return res.json();
  };
  const save = async (table, body, conflict) => {
    try { await fetchImpl(`${base}/${table}?on_conflict=${conflict}`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json', prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(body), signal: AbortSignal.timeout(4000) }); } catch { /* read again next time */ }
  };
  const asked = Number(id);
  try {
    // The other seasons of the series: MyAnimeList entries linked to the same series, in order. Specials (season 0) are left out.
    let entries = [];
    try {
      const [link] = await get(`mal_imdb?mal_id=eq.${id}&select=imdb,season`);
      if (link) entries = await get(`mal_imdb?imdb=eq.${link.imdb}&season=gt.0&select=mal_id,season&order=season.asc,mal_id.asc&limit=20`);
    } catch { /* this show alone */ }
    if (!entries.some((e) => e.mal_id === asked)) entries = [{ mal_id: asked, season: 1 }];
    const ids = entries.map((e) => e.mal_id);
    const inList = `in.(${ids.join(',')})`;

    const states = new Map();
    const stored = new Map(ids.map((m) => [m, new Map()]));
    for (const row of await get(`mal_episode_state?mal_id=${inList}&select=mal_id,title,mal_score,next_page,done,updated_at`)) states.set(row.mal_id, row);
    for (let at = 0; at < 20000; at += 1000) {
      const part = await get(`mal_episodes?mal_id=${inList}&select=mal_id,episode,title,score&order=mal_id.asc,episode.asc&limit=1000&offset=${at}`);
      for (const r of part) stored.get(r.mal_id)?.set(r.episode, r);
      if (part.length < 1000) break;
    }

    // Read from Jikan what is missing or a week old: the asked show first, within a time limit.
    const until = Date.now() + 25000;
    const order = [asked, ...ids.filter((m) => m !== asked)];
    let partial = false;
    let down = false;
    let reason = null;
    for (const malId of order) {
      let state = states.get(malId);
      if (state?.done && Date.now() - Date.parse(state.updated_at) < WEEK) continue;
      if (state?.done) state = { ...state, next_page: 1, done: false }; // a week old: read it again
      for (let step = 0; step < 30 && !state?.done && !down && Date.now() < until - 800; step++) {
        const got = await jikanStep(malId, state, fetchImpl, until);
        if (got.failed) { down = true; reason = got.reason; break; }
        state = { ...got.state, updated_at: new Date().toISOString() };
        states.set(malId, state);
        for (const e of got.episodes) stored.get(malId).set(e.episode, { mal_id: malId, ...e });
        await Promise.all([
          got.episodes.length ? save('mal_episodes', got.episodes.map((e) => ({ mal_id: malId, ...e })), 'mal_id,episode') : null,
          save('mal_episode_state', [{ mal_id: malId, title: state.title, mal_score: state.mal_score, next_page: state.next_page, done: state.done, updated_at: state.updated_at }], 'mal_id'),
        ]);
        if (!state.done) await new Promise((r) => setTimeout(r, 350));
      }
      if (!state?.done && !down) partial = true;
    }
    const anilist = await anilistScores(ids, fetchImpl, Date.now() + 3000);

    // One column per MyAnimeList entry that has episodes, numbered in order.
    const seasons = [];
    const rows = [];
    for (const e of entries) {
      const eps = [...stored.get(e.mal_id).values()].sort((a, b) => a.episode - b.episode);
      if (!eps.length) continue;
      const n = seasons.length + 1;
      const state = states.get(e.mal_id) ?? {};
      seasons.push({ season: n, mal_id: e.mal_id, title: state.title ?? null, mal: state.mal_score ?? null, anilist: anilist.has(e.mal_id) ? round1(anilist.get(e.mal_id) / 10) : null });
      // [season, episode, score out of 10 or null, 0, title, MAL id]: the same compact rows as before.
      for (const ep of eps) rows.push([n, ep.episode, ep.score ? round1(ep.score * 2) : null, 0, ep.title, e.mal_id]);
    }
    const mine = seasons.find((s) => s.mal_id === asked);
    if (!mine && !partial) return json({ found: false, ...(down && { unavailable: reason ?? 'MyAnimeList did not answer' }) }, 200, down ? {} : { 'cache-control': 'public, max-age=3600, s-maxage=21600' });
    return json({
      found: rows.length > 0, malId: asked, season: mine?.season ?? null, seasons, episodes: rows,
      ...(partial && { partial: true }),
    }, 200, partial || down ? {} : { 'cache-control': 'public, max-age=3600, s-maxage=21600' });
  } catch {
    return json({ error: 'could not load the ratings' }, 502);
  }
}
