import { json, shared } from './http.js';
import { graph } from './graph.js';
import { links } from './links.js';
import { malFacts } from './malFacts.js';

const RANKINGS = ['all', 'airing', 'upcoming', 'tv', 'movie', 'ova', 'special', 'bypopularity', 'favorite'];
const FIELDS = 'alternative_titles,mean,rank,popularity,num_list_users,media_type,num_episodes,start_season,start_date,genres,studios,synopsis,status,nsfw';
const FORMATS = { tv: 'TV', movie: 'MOVIE', ova: 'OVA', ona: 'ONA', special: 'SPECIAL', tv_special: 'SPECIAL', music: 'MUSIC' };
const AIRING = { currently_airing: 'RELEASING', finished_airing: 'FINISHED', not_yet_aired: 'NOT_YET_RELEASED' };

// MyAnimeList node -> the show shape the app uses.
function toShow(n) {
  const en = n.alternative_titles?.en;
  const show = { id: String(n.id), title: en || n.title, altTitles: [...new Set([en && n.title, n.alternative_titles?.ja, ...(n.alternative_titles?.synonyms ?? [])].filter(Boolean))], genres: (n.genres ?? []).map((g) => g.name) };
  const extra = {
    img: n.main_picture?.large ?? n.main_picture?.medium, mean: n.mean, rank: n.rank, members: n.num_list_users,
    format: FORMATS[n.media_type], episodes: n.num_episodes, airing: AIRING[n.status], studio: n.studios?.[0]?.name,
    year: n.start_season?.year ?? (Number(n.start_date?.slice(0, 4)) || undefined), synopsis: n.synopsis,
  };
  for (const [k, v] of Object.entries(extra)) if (v) show[k] = v;
  return show;
}

// ?ranking=all&offset=0 or ?q=title&offset=0 (public data, no login needed).
async function browse(params, env, fetchImpl) {
  const q = (params.get('q') ?? '').trim();
  const ranking = params.get('ranking');
  const offset = Number(params.get('offset') ?? 0);
  if (!Number.isInteger(offset) || offset < 0 || offset > 30000) return json({ error: 'invalid offset' }, 400);
  if (ranking ? !RANKINGS.includes(ranking) : q.length < 3 || q.length > 64) return json({ error: ranking ? 'unknown ranking' : 'type 3 to 64 characters' }, 400);
  if (!env.MAL_CLIENT_ID) return json({ error: 'MAL_CLIENT_ID is not configured on the server' }, 503);
  const size = ranking ? 50 : 100;
  const query = new URLSearchParams({ ...(ranking ? { ranking_type: ranking } : { q }), limit: size, offset, fields: FIELDS, nsfw: 'true' });
  try {
    const res = await fetchImpl(`https://api.myanimelist.net/v2/anime${ranking ? '/ranking' : ''}?${query}`, {
      headers: { 'x-mal-client-id': env.MAL_CLIENT_ID }, signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return json({ error: `MyAnimeList error ${res.status}` }, 502);
    const body = await res.json();
    // nsfw=true also brings back ordinary shows MAL marks as borderline; explicit ones are dropped.
    const shows = body.data.filter(({ node }) => node.nsfw !== 'black').map(({ node, ranking: place }) => ({ ...toShow(node), ...(place && { position: place.rank }) }));
    return shared({ shows, next: body.paging?.next ? offset + size : null }, 3600);
  } catch {
    return json({ error: 'could not reach MyAnimeList' }, 502);
  }
}

// ?pictures=ID: every poster of a show, its main one first.
async function pictures(params, env, fetchImpl) {
  const id = params.get('pictures');
  if (!/^\d{1,8}$/.test(id)) return json({ error: 'invalid id' }, 400);
  if (!env.MAL_CLIENT_ID) return json({ error: 'MAL_CLIENT_ID is not configured on the server' }, 503);
  try {
    const res = await fetchImpl(`https://api.myanimelist.net/v2/anime/${id}?fields=main_picture,pictures`, { headers: { 'x-mal-client-id': env.MAL_CLIENT_ID }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return json({ error: `MyAnimeList error ${res.status}` }, res.status === 404 ? 404 : 502);
    const body = await res.json();
    const urls = [body.main_picture, ...(body.pictures ?? [])].map((p) => p?.large ?? p?.medium).filter(Boolean);
    return shared({ pictures: [...new Set(urls)].slice(0, 40) }, 86400);
  } catch {
    return json({ error: 'could not reach MyAnimeList' }, 502);
  }
}

export async function anime(request, env, fetchImpl = fetch) {
  const params = new URL(request.url).searchParams;
  if (params.has('ranking') || params.has('q')) return browse(params, env, fetchImpl);
  if (params.has('pictures')) return pictures(params, env, fetchImpl);
  if (params.has('links')) return links(params, env, fetchImpl, request);
  if (params.has('story') || params.has('graph') || params.has('related') || params.has('cards')) return graph(request, env, fetchImpl);
  const id = params.get('id') ?? '';
  if (!/^\d{1,8}$/.test(id)) return json({ error: 'invalid id' }, 400);
  if (!env.MAL_CLIENT_ID) return json({ error: 'MAL_CLIENT_ID is not configured on the server' }, 503);
  try {
    const { status, facts } = await malFacts(id, env, fetchImpl);
    return facts ? shared(facts, 3600) : json({ error: `MyAnimeList error ${status}` }, status === 404 ? 404 : 502);
  } catch {
    return json({ error: 'could not reach MyAnimeList' }, 502);
  }
}
