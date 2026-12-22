// IMDb episode ratings for one MyAnimeList show. GET /api/episodes?id=MAL_ID
// The data is copied from IMDb's datasets once a day (scripts/imdb-sync.mjs); it is public, so no login is needed.
import { json } from './http.js';
import { malFacts } from './malFacts.js';
import { locate, placeEntries, placeWhole } from './seasons.js';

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

const KITSU = 'https://kitsu.io/api/edge';
const KITSU_HEADERS = { accept: 'application/vnd.api+json' };
const PAGE = 20; // Kitsu gives at most 20 episodes a page

/**
 * One step of reading English episode names from Kitsu for a MyAnimeList entry. `state` is what was done so far:
 * { kitsu_id, total, next_offset, done }. Returns { titles: Map(number -> title), state }; never throws.
 * Several pages are read at once; only an unbroken run from the saved offset counts, so nothing is skipped.
 */
export async function kitsuStep(malId, state, fetchImpl, until, pages = 4) {
  const next = { kitsu_id: null, total: null, next_offset: 0, done: false, ...state };
  const titles = new Map();
  const timeout = () => AbortSignal.timeout(Math.max(500, Math.min(3000, until - Date.now())));
  try {
    if (next.kitsu_id == null) {
      const res = await fetchImpl(`${KITSU}/mappings?filter%5BexternalSite%5D=myanimelist%2Fanime&filter%5BexternalId%5D=${malId}&include=item&fields%5Banime%5D=canonicalTitle`, { headers: KITSU_HEADERS, signal: timeout() });
      if (!res.ok) return { titles, state: next, failed: true };
      const id = Number((await res.json())?.included?.[0]?.id);
      if (!Number.isInteger(id)) return { titles, state: { ...next, done: true } };
      next.kitsu_id = id;
    }
    const got = await Promise.all(Array.from({ length: pages }, async (_, i) => {
      try {
        const res = await fetchImpl(`${KITSU}/anime/${next.kitsu_id}/episodes?page%5Blimit%5D=${PAGE}&page%5Boffset%5D=${next.next_offset + i * PAGE}&fields%5Bepisodes%5D=number,titles`, { headers: KITSU_HEADERS, signal: timeout() });
        return res.ok ? res.json() : null;
      } catch { return null; }
    }));
    for (const body of got) {
      if (!body) return { titles, state: next, failed: titles.size === 0 && next.next_offset === (state?.next_offset ?? 0) };
      if (Number.isInteger(body.meta?.count)) next.total = body.meta.count;
      const rows = Array.isArray(body.data) ? body.data : [];
      for (const e of rows) {
        const t = e?.attributes?.titles ?? {};
        const title = typeof t.en_us === 'string' ? t.en_us.trim().slice(0, 300) : '';
        if (Number.isInteger(e?.attributes?.number) && title && title !== t.en_jp && title !== t.ja_jp) titles.set(e.attributes.number, title);
      }
      next.next_offset += PAGE;
      if (rows.length < PAGE || (next.total != null && next.next_offset >= next.total)) { next.done = true; break; }
    }
  } catch { return { titles, state: next, failed: true }; }
  return { titles, state: next };
}

/**
 * Episode counts of MyAnimeList entries from AniList (an airing show counts what has aired): Map of MAL id -> count.
 * `kinds` (a Map) is told what each is: 'MOVIE', or AniList's status.
 */
export async function episodeCounts(malIds, fetchImpl, kinds = new Map()) {
  const out = new Map();
  for (let i = 0; i < malIds.length; i += 50) {
    try {
      const res = await fetchImpl('https://graphql.anilist.co', {
        method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ query: 'query($ids:[Int]){Page(perPage:50){media(idMal_in:$ids,type:ANIME){idMal format status episodes nextAiringEpisode{episode}}}}', variables: { ids: malIds.slice(i, i + 50) } }),
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) continue;
      for (const m of (await res.json())?.data?.Page?.media ?? []) {
        const n = m.nextAiringEpisode?.episode ? m.nextAiringEpisode.episode - 1 : m.episodes;
        if (m.idMal) kinds.set(m.idMal, m.format === 'MOVIE' ? 'MOVIE' : m.nextAiringEpisode ? 'RELEASING' : m.status ?? null);
        if (m.idMal && m.format !== 'MOVIE' && Number.isInteger(n) && n > 0) out.set(m.idMal, n);
      }
    } catch { /* fewer counts: those seasons show what IMDb has */ }
  }
  return out;
}

/** The counts to use: MyAnimeList's own for finished shows, as the two sites count some differently. Never throws. */
async function countEntries(malIds, { env, fetchImpl, get, until }) {
  const kinds = new Map();
  const cards = get(`anime_cards?mal_id=in.(${malIds.join(',')})&select=mal_id,card`).catch(() => []);
  const counts = await episodeCounts(malIds, fetchImpl, kinds);
  const known = new Set();
  for (const { mal_id, card } of await cards) {
    if (!card?.whole || card.format === 'MOVIE' || !(card.episodes > 0)) continue;
    counts.set(mal_id, card.episodes);
    known.add(mal_id);
  }
  const ask = env.MAL_CLIENT_ID ? malIds.filter((id) => kinds.get(id) === 'FINISHED' && !known.has(id)).slice(0, 12) : [];
  await Promise.all(ask.map(async (id) => {
    const { facts } = await malFacts(id, env, fetchImpl, Math.max(500, Math.min(2500, until - Date.now()))).catch(() => ({}));
    if (facts?.episodes) counts.set(id, facts.episodes);
  }));
  return { counts, kinds };
}

/**
 * IMDb misses episodes, and whole seasons, of many anime. Every season gets as many episodes as its MyAnimeList entries have
 * (`entries`: [{ mal_id, season }], `counts`: MAL id -> episodes); the ones IMDb lacks come with no rating.
 */
export function fillSeasons(rows, entries, counts) {
  const have = new Set(rows.map((r) => `${r.season}:${r.episode}`));
  const total = new Map();
  for (const e of entries) if (e.season > 0 && counts.has(e.mal_id)) total.set(e.season, (total.get(e.season) ?? 0) + counts.get(e.mal_id));
  const out = [...rows];
  for (const [season, n] of total) {
    for (let ep = 1; ep <= Math.min(n, 3000); ep++) if (!have.has(`${season}:${ep}`)) out.push({ season, episode: ep, rating: null, votes: 0, title: null, imdb: null });
  }
  return out.sort((a, b) => a.season - b.season || a.episode - b.episode);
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
    const entries = [{ mal_id: Number(id), season: link.season }];
    try {
      const others = await get(`mal_imdb?imdb=eq.${link.imdb}&mal_id=neq.${id}&or=(season.gt.0,season.is.null)&select=mal_id,season&order=season.asc&limit=40`);
      entries.push(...others);
    } catch { /* the asked show alone is enough */ }
    const seasoned = entries.filter((e) => e.season !== 0).sort((a, b) => (a.season ?? 0) - (b.season ?? 0) || a.mal_id - b.mal_id);
    const raw = new Map(seasoned.map((e) => [e.mal_id, new Map()])); // MAL id -> episode number -> English title
    const put = (entry, n, title) => raw.get(entry.mal_id).set(n, title);

    // Kitsu's English names are kept in the database as they are read, so a long series fills in over a few visits.
    const ids = seasoned.map((e) => e.mal_id);
    const inList = `in.(${ids.join(',')})`;
    const counting = countEntries(ids, { env, fetchImpl, get, until });
    const states = new Map();
    try {
      for (const row of await get(`episode_title_state?mal_id=${inList}&select=mal_id,kitsu_id,total,next_offset,done`)) states.set(row.mal_id, row);
      for (let at = 0; at < 10000; at += 1000) {
        const part = await get(`episode_titles?mal_id=${inList}&select=mal_id,episode,title&order=mal_id.asc,episode.asc&limit=1000&offset=${at}`);
        for (const r of part) { const entry = seasoned.find((e) => e.mal_id === r.mal_id); if (entry) put(entry, r.episode, r.title); }
        if (part.length < 1000) break;
      }
    } catch { /* not stored yet: the steps below start from nothing */ }
    const save = async (table, body, conflict) => {
      try { await fetchImpl(`${base}/${table}?on_conflict=${conflict}`, { method: 'POST', headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json', prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(body), signal: AbortSignal.timeout(4000) }); } catch { /* it will be read again next time */ }
    };
    const kitsuUntil = Math.min(until, Date.now() + 4500);
    let partial = false;
    let kitsuDown = false;
    for (const entry of seasoned) {
      let state = states.get(entry.mal_id) ?? {};
      for (let step_ = 0; step_ < 8 && !state.done && !kitsuDown && Date.now() < kitsuUntil; step_++) {
        const step = await kitsuStep(entry.mal_id, state, fetchImpl, kitsuUntil);
        if (step.failed) { kitsuDown = true; break; }
        for (const [n, title] of step.titles) put(entry, n, title);
        state = step.state;
        states.set(entry.mal_id, state);
        await Promise.all([
          step.titles.size ? save('episode_titles', [...step.titles].map(([episode, title]) => ({ mal_id: entry.mal_id, episode, title })), 'mal_id,episode') : null,
          save('episode_title_state', [{ mal_id: entry.mal_id, kitsu_id: state.kitsu_id, total: state.total, next_offset: state.next_offset, done: !!state.done, updated_at: new Date().toISOString() }], 'mal_id'),
        ]);
      }
      if (!state.done && !kitsuDown) partial = true;
    }

    // AniList's streaming listings only fill gaps: for sequels they often repeat the first season's episodes.
    const listed = await anilistTitles(ids, fetchImpl, until);
    const firstNames = new Set();
    for (const entry of seasoned) {
      const names = listed.get(entry.mal_id);
      if (!names) continue;
      const first = names.get(Math.min(...names.keys()));
      if (firstNames.has(first)) continue; // the same list as an earlier season
      firstNames.add(first);
      for (const [n, title] of names) if (!raw.get(entry.mal_id).has(n)) put(entry, n, title);
    }
    // Jikan is only asked when Kitsu could not be reached.
    if (kitsuDown) {
      const health = { down: false };
      const jikanUntil = Math.min(until, Date.now() + 3000);
      for (const entry of seasoned) {
        if (health.down || Date.now() >= jikanUntil) break;
        for (const [n, title] of await jikanTitles(entry.mal_id, fetchImpl, jikanUntil, 12, health)) if (!raw.get(entry.mal_id).has(n)) put(entry, n, title);
      }
    }
    // Parts of one IMDb season (Season 3 Part 2) number their episodes from 1 again: they follow the earlier parts.
    const { counts, kinds } = await counting;
    const lengths = new Map(ids.map((m) => {
      const names = raw.get(m);
      return [m, kinds.get(m) === 'MOVIE' ? 0 : counts.get(m) ?? states.get(m)?.total ?? (names.size ? Math.max(...names.keys()) : 0)];
    }));
    const numbered = placeEntries(seasoned, lengths, rows, new Set(ids.filter((m) => kinds.get(m) === 'RELEASING')));
    const placed = [...placeWhole(seasoned.filter((e) => e.season === null).map((e) => e.mal_id), lengths, rows, numbered), ...numbered];
    const named = new Map(); // "season:episode" -> English title
    for (const e of placed) {
      // Over several seasons the numbers only tell which episode it is when IMDb has them all.
      if (e.through > e.season && rows.filter((r) => r.episode > 0 && r.season >= e.season && r.season <= e.through).length !== lengths.get(e.mal_id)) continue;
      for (const [n, title] of raw.get(e.mal_id)) { const at = locate(e.season === null ? { ...e, season: 1, through: 1 } : e, n, rows); if (at) named.set(at.join(':'), title); }
    }
    // A borrowed name that turns up in more than one season is a repeat (a list of the first season given for a later one):
    // those episodes keep IMDb's own name.
    const seasonsOf = new Map();
    for (const [k, title] of named) { const season = k.split(':')[0]; if (!seasonsOf.has(title)) seasonsOf.set(title, new Set()); seasonsOf.get(title).add(season); }
    const nameOf = (r) => { const t = named.get(`${r.season}:${r.episode}`); return t && seasonsOf.get(t).size === 1 ? t : r.title; };
    // Every season as long as MyAnimeList says it is, and the seasons IMDb does not have.
    // An entry over several seasons says nothing about the length of each.
    const single = rows.every((r) => r.season <= 1);
    const full = fillSeasons(rows, placed.filter((e) => e.through === e.season).map((e) => (e.season === null && single ? { ...e, season: 1 } : e)), counts);
    const mine = placed.find((e) => e.mal_id === Number(id));
    return json({
      found: true, imdb: link.imdb, season: mine ? mine.season : link.season, title: series?.title ?? null, updatedAt: series?.updated_at ?? null,
      // [season, episode, rating or null, votes, title, imdb id]: compact, as long series have over a thousand.
      episodes: full.filter((r) => r.season > 0 && r.episode > 0).map((r) => [r.season, r.episode, r.rating, r.votes ?? 0, nameOf(r), r.imdb]),
      // Where each MyAnimeList entry sits: [id, season, episodes before it, its last episode or null for the
      // rest of the season, the last season it runs on into].
      parts: placed.map((e) => [e.mal_id, e.season, e.from, e.to, e.through]),
      // More English names are still being read: ask again soon.
      ...(partial && { partial: true }),
    }, 200, partial ? {} : cache);
  } catch {
    return json({ error: 'could not load the ratings' }, 502);
  }
}
