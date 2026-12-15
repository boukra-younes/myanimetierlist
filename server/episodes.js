// IMDb episode ratings for one MyAnimeList show. GET /api/episodes?id=MAL_ID
// The data is copied from IMDb's datasets once a day (scripts/imdb-sync.mjs); it is public, so no login is needed.
import { json } from './http.js';

const JIKAN = 'https://api.jikan.moe/v4';

/**
 * English episode names of one MyAnimeList entry from Jikan: Map of episode number -> title.
 * MyAnimeList lists the romaji or Japanese name separately, so a title that is only that is not English.
 * Stops at `until` (a time), keeping what it has; any failure just means fewer names.
 */
export async function jikanTitles(malId, fetchImpl, until, maxPages = 12, health = { down: false }) {
  const out = new Map();
  for (let page = 1; page <= maxPages && Date.now() < until && !health.down; page++) {
    let body;
    try {
      const res = await fetchImpl(`${JIKAN}/anime/${malId}/episodes?page=${page}`, { signal: AbortSignal.timeout(Math.max(500, Math.min(1500, until - Date.now()))) });
      if (!res.ok) { health.down = true; break; }
      body = await res.json();
    } catch { health.down = true; break; } // once it fails, the other seasons do not wait for it too
    for (const e of Array.isArray(body?.data) ? body.data : []) {
      const title = typeof e?.title === 'string' ? e.title.trim().slice(0, 300) : '';
      if (!Number.isInteger(e?.mal_id) || !title || title === e.title_romanji || title === e.title_japanese) continue;
      out.set(e.mal_id, title);
    }
    if (!body?.pagination?.has_next_page) break;
    await new Promise((r) => setTimeout(r, 380)); // Jikan allows about 3 requests a second
  }
  return out;
}

/**
 * English episode names from AniList's streaming listings ("Episode 3 - City of Heresy"): Map of MAL id -> Map of number -> title.
 * Not every episode is listed; the rest keep their other names.
 */
export async function anilistTitles(malIds, fetchImpl, until) {
  const out = new Map();
  if (!malIds.length || Date.now() >= until) return out;
  try {
    const res = await fetchImpl('https://graphql.anilist.co', {
      method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ query: 'query($ids:[Int]){Page(perPage:10){media(idMal_in:$ids,type:ANIME){idMal streamingEpisodes{title}}}}', variables: { ids: malIds.slice(0, 10) } }),
      signal: AbortSignal.timeout(Math.max(500, Math.min(4000, until - Date.now()))),
    });
    if (!res.ok) return out;
    for (const m of (await res.json())?.data?.Page?.media ?? []) {
      const names = new Map();
      for (const e of m.streamingEpisodes ?? []) {
        const hit = /^\s*(?:Episode|Ep\.?|E)\s*(\d+)\s*[-–—:.]\s*(\S.*)$/i.exec(e?.title ?? '');
        if (hit && !names.has(Number(hit[1]))) names.set(Number(hit[1]), hit[2].trim().slice(0, 300));
      }
      if (m.idMal && names.size) out.set(m.idMal, names);
    }
  } catch { /* fewer names, nothing more */ }
  return out;
}

export async function episodes(request, env, fetchImpl = fetch) {
  const id = new URL(request.url).searchParams.get('id') ?? '';
  if (!/^\d{1,8}$/.test(id)) return json({ error: 'bad id' }, 400);
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'ratings are not configured on this server' }, 503);
  const base = `${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1`;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const get = async (path) => {
    const res = await fetchImpl(`${base}/${path}`, { headers: { apikey: key, authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(String(res.status));
    return res.json();
  };
  const cache = { 'cache-control': 'public, max-age=3600, s-maxage=21600' };
  try {
    const [link] = await get(`mal_imdb?mal_id=eq.${id}&select=imdb,season`);
    if (!link) return json({ found: false }, 200, cache);
    const [series] = await get(`imdb_series?imdb=eq.${link.imdb}&select=title,updated_at`);
    // The database answers at most 1000 rows at a time, and long series have more (One Piece has over 1100).
    const rows = [];
    for (let at = 0; at < 10000; at += 1000) {
      const part = await get(`imdb_episodes?parent=eq.${link.imdb}&select=season,episode,imdb,title,rating,votes&order=season.asc,episode.asc&limit=1000&offset=${at}`);
      rows.push(...part);
      if (part.length < 1000) break;
    }
    // English names from Jikan for this entry (and the other seasons IMDb lumps into the same series), within a time limit.
    const until = Date.now() + 6500;
    const entries = [{ mal_id: Number(id), season: link.season ?? (rows.some((r) => r.season === 1) ? 1 : null) }];
    try {
      const others = await get(`mal_imdb?imdb=eq.${link.imdb}&mal_id=neq.${id}&season=not.is.null&select=mal_id,season&order=season.asc&limit=6`);
      entries.push(...others);
    } catch { /* the asked show alone is enough */ }
    const named = new Map(); // "season:episode" -> English title
    const listed = await anilistTitles(entries.filter((e) => e.season != null).map((e) => e.mal_id), fetchImpl, until);
    for (const entry of entries) for (const [n, title] of listed.get(entry.mal_id) ?? []) named.set(`${entry.season}:${n}`, title);
    // Jikan is checked after, and wins where it has a name.
    const health = { down: false };
    const jikanUntil = Math.min(until, Date.now() + 3000);
    for (const entry of entries) {
      if (entry.season == null || health.down || Date.now() >= jikanUntil) continue;
      const have = rows.filter((r) => r.season === entry.season && named.has(`${entry.season}:${r.episode}`)).length;
      if (have && have >= rows.filter((r) => r.season === entry.season).length) continue; // AniList already named them all
      for (const [n, title] of await jikanTitles(entry.mal_id, fetchImpl, jikanUntil, 12, health)) named.set(`${entry.season}:${n}`, title);
    }
    return json({
      found: true, imdb: link.imdb, season: link.season, title: series?.title ?? null, updatedAt: series?.updated_at ?? null,
      // [season, episode, rating or null, votes, title, imdb id]: compact, as long series have over a thousand.
      episodes: rows.filter((r) => r.season > 0 && r.episode > 0).map((r) => [r.season, r.episode, r.rating, r.votes ?? 0, named.get(`${r.season}:${r.episode}`) ?? r.title, r.imdb]),
    }, 200, cache);
  } catch {
    return json({ error: 'could not load the ratings' }, 502);
  }
}
