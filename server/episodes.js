// IMDb episode ratings for one MyAnimeList show. GET /api/episodes?id=MAL_ID
// The data is copied from IMDb's datasets once a day (scripts/imdb-sync.mjs); it is public, so no login is needed.
import { json } from './http.js';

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
    const rows = await get(`imdb_episodes?parent=eq.${link.imdb}&select=season,episode,imdb,title,rating,votes&order=season.asc,episode.asc&limit=5000`);
    return json({
      found: true, imdb: link.imdb, season: link.season, title: series?.title ?? null, updatedAt: series?.updated_at ?? null,
      // [season, episode, rating or null, votes, title, imdb id]: compact, as long series have over a thousand.
      episodes: rows.filter((r) => r.season > 0 && r.episode > 0).map((r) => [r.season, r.episode, r.rating, r.votes ?? 0, r.title, r.imdb]),
    }, 200, cache);
  } catch {
    return json({ error: 'could not load the ratings' }, 502);
  }
}
