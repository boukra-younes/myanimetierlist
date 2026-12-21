// The seasons of the series one MyAnimeList show belongs to, and AniList's score of each. GET /api/episodes?id=MAL_ID
// The browser then reads each season's episode scores from MyAnimeList through Jikan, which does not answer this server.
import { json } from './http.js';

/** AniList's average score of each MyAnimeList id, out of 100: { id: score }. Any failure means none. */
export async function anilistScores(malIds, fetchImpl) {
  const out = {};
  if (!malIds.length) return out;
  try {
    const res = await fetchImpl('https://graphql.anilist.co', {
      method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ query: 'query($ids:[Int]){Page(perPage:25){media(idMal_in:$ids,type:ANIME){idMal averageScore}}}', variables: { ids: malIds.slice(0, 25) } }),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return out;
    for (const m of (await res.json())?.data?.Page?.media ?? []) if (m.idMal && m.averageScore) out[m.idMal] = m.averageScore;
  } catch { /* no AniList scores this time */ }
  return out;
}

export async function episodes(request, env, fetchImpl = fetch) {
  const id = new URL(request.url).searchParams.get('id') ?? '';
  if (!/^\d{1,8}$/.test(id)) return json({ error: 'bad id' }, 400);
  const asked = Number(id);
  // Seasons of one series, in order, from the daily series links. Specials (season 0) are left out.
  let entries = [];
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    const base = `${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1`;
    const key = env.SUPABASE_SERVICE_ROLE_KEY;
    const get = async (path) => {
      const res = await fetchImpl(`${base}/${path}`, { headers: { apikey: key, authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(String(res.status));
      return res.json();
    };
    try {
      const [link] = await get(`mal_imdb?mal_id=eq.${id}&select=imdb,season`);
      if (link) entries = (await get(`mal_imdb?imdb=eq.${link.imdb}&season=gt.0&select=mal_id&order=season.asc,mal_id.asc&limit=20`)).map((e) => e.mal_id);
    } catch { /* this show alone */ }
  }
  if (!entries.includes(asked)) entries = [asked];
  const anilist = await anilistScores(entries, fetchImpl);
  return json({ malId: asked, entries, anilist }, 200, { 'cache-control': 'public, max-age=3600, s-maxage=86400' });
}
