// IMDb's episode ratings for the series a MyAnimeList show belongs to. GET /api/episodes?id=MAL_ID&v=8
// IMDb's data is copied from its datasets once a day (scripts/imdb-sync.mjs); it is public, so no login is needed.
//
// The seasons are MyAnimeList's: every entry with its own episodes, counted from 1. Which of IMDb's episodes those are is worked
// out in align.js, what is a season and what an extra in seasons.js, and what they are called in labels.js.
import { cardsFor, countCards, graphFor, lookups, saveCards } from './graph.js';
import { json } from './http.js';
import { NUMBERED, alike } from './align.js';
import { beyond, label, titlesOf } from './labels.js';
import { malFacts } from './malFacts.js';
import { episodeNames } from './names.js';
import { arrange } from './seasons.js';

const APART = new Set(['MOVIE', 'MUSIC']); // not episodes of anything
const NOT_THEIRS = new Set(['ALTERNATIVE', 'SUMMARY', 'SPIN_OFF', 'COMPILATION', 'CONTAINS', 'SOURCE', 'ADAPTATION']); // related, but another series
const CHAIN = new Set(['SEQUEL', 'PREQUEL']);

/** How many episodes of these shows have aired, from AniList: Map of MAL id -> { n, airing }. Never throws. */
export async function airedCounts(malIds, fetchImpl, timeout = 4000) {
  const out = new Map();
  for (let i = 0; i < malIds.length; i += 50) {
    try {
      const res = await fetchImpl('https://graphql.anilist.co', {
        method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ query: 'query($ids:[Int]){Page(perPage:50){media(idMal_in:$ids,type:ANIME){idMal status episodes nextAiringEpisode{episode}}}}', variables: { ids: malIds.slice(i, i + 50) } }),
        signal: AbortSignal.timeout(timeout),
      });
      if (!res.ok) continue;
      for (const m of (await res.json())?.data?.Page?.media ?? []) {
        if (!m.idMal) continue;
        const next = m.nextAiringEpisode?.episode;
        out.set(m.idMal, { n: next ? next - 1 : m.episodes ?? null, airing: next > 1 ? 'RELEASING' : m.status ?? null });
      }
    } catch { /* those are laid out as far as IMDb has ratings */ }
  }
  return out;
}

/** The IMDb series a show belongs to: its own link, or that of a show it follows or belongs to. { imdb } or null. */
async function seriesOf(id, get, ctx) {
  const [link] = await get(`mal_imdb?mal_id=eq.${id}&select=imdb,season`);
  if (link) return link;
  const seen = new Set([id]);
  let level = [id];
  for (let round = 0; round < 3 && level.length; round++) {
    const { records } = await graphFor(level, ctx);
    const edges = [...records.values()].flatMap((r) => r.e).filter(([type, other]) => !NOT_THEIRS.has(type) && !seen.has(other));
    const near = [...new Set(edges.map((e) => e[1]))].slice(0, 50);
    if (!near.length) return null;
    for (const other of near) seen.add(other);
    const links = await get(`mal_imdb?mal_id=in.(${near.join(',')})&select=mal_id,imdb,season`);
    const found = near.map((x) => links.find((l) => String(l.mal_id) === x)).filter(Boolean);
    const best = found.find((l) => l.season !== 0) ?? found[0];
    if (best) return best;
    level = [...new Set(edges.filter(([type]) => CHAIN.has(type)).map((e) => e[1]))];
  }
  return null;
}

/**
 * Shows related to a series' entries `ids` that the link list does not have in it. { found: their ids, near: Map id -> ids it is
 * related to, done: all of it could be read }.
 */
async function relatives(ids, imdb, get, ctx) {
  const found = [];
  const near = new Map(ids.map((id) => [id, new Set()]));
  const known = new Set(ids);
  let level = ids, done = true;
  for (let round = 0; round < 3 && level.length; round++) {
    if (Date.now() > ctx.until - 1500) { done = false; break; }
    const { records, missing } = await graphFor(level.slice(0, 50), ctx);
    if (missing.length) done = false;
    const fresh = new Map(); // id -> it is a sequel or prequel
    for (const [id, { e }] of records) {
      for (const [type, other, format] of e) {
        if (NOT_THEIRS.has(type) || APART.has(format)) continue;
        if (!near.has(other)) near.set(other, new Set());
        near.get(other).add(id);
        near.get(id)?.add(other);
        if (!known.has(other)) fresh.set(other, fresh.get(other) || CHAIN.has(type));
      }
    }
    if (!fresh.size) break;
    const links = await get(`mal_imdb?mal_id=in.(${[...fresh.keys()].join(',')})&select=mal_id,imdb`);
    for (const l of links) if (l.imdb !== imdb) fresh.delete(String(l.mal_id));
    for (const id of fresh.keys()) { known.add(id); found.push(id); }
    level = [...fresh].filter(([, chain]) => chain).map(([id]) => id);
  }
  return { found, near, done };
}

/**
 * What is known of these shows: Map id -> { id, title, altTitles, format, year, n, open }, with the episodes MyAnimeList counts, and
 * only those that have aired for a show on air. Films and what is not out yet are left out. `rough`: some could not be looked up.
 */
async function readShows(ids, ctx) {
  const { env, fetchImpl, until } = ctx;
  const cards = await cardsFor(ids, ctx);
  await countCards(cards, ctx);
  const gone = new Set(); // MyAnimeList does not have it either
  const out = new Map();
  for (const [id, c] of cards) out.set(id, { id, title: c.title, altTitles: c.altTitles, format: c.format ?? null, year: c.year ?? null, n: c.episodes ?? null, airing: c.airing ?? null });
  // AniList does not know some of them.
  await Promise.all(ids.filter((id) => !out.has(id)).slice(0, env.MAL_CLIENT_ID ? 12 : 0).map(async (id) => {
    const { facts, status } = await malFacts(id, env, fetchImpl, Math.max(500, Math.min(2500, until - Date.now()))).catch(() => ({}));
    if (facts) out.set(id, { id, title: facts.title ?? null, altTitles: [], format: facts.format ?? null, year: facts.year ?? null, n: facts.episodes ?? null, airing: facts.airing ?? null });
    else if (status === 404) gone.add(id);
  }));
  // Counts not compared with MyAnimeList yet have their turn on the next visit.
  let rough = ids.some((id) => !out.has(id) && !gone.has(id)) || (!!env.MAL_CLIENT_ID && [...cards.values()].some((c) => c.airing === 'FINISHED' && !c.whole));
  const airing = [...out.values()].filter((s) => s.airing !== 'FINISHED' && !APART.has(s.format)).map((s) => Number(s.id));
  const aired = airing.length ? await airedCounts(airing, fetchImpl, Math.max(500, Math.min(4000, until - Date.now()))) : new Map();
  for (const s of out.values()) {
    const now = aired.get(Number(s.id));
    if (now) { s.airing = now.airing; s.n = now.n; } else if (s.airing !== 'FINISHED' && !APART.has(s.format)) { if (s.airing === 'RELEASING') s.n = null; rough = true; }
    s.open = s.airing === 'RELEASING';
  }
  return { shows: out, rough };
}

const cut = (t) => (t ?? '').slice(0, 300) || null;
/**
 * The name of an episode: the borrowed one for its number (`names`), unless IMDb says it is another episode's. IMDb's own name
 * otherwise; "Episode #1.5" is none.
 */
function namer(seasons, names) {
  const titles = seasons.map((s) => (s.rows ?? []).map((r) => (r?.title && !NUMBERED.test(r.title) ? r.title : null)));
  const lists = [];
  for (const s of seasons) {
    const list = names.get(s.show?.id);
    const repeated = (other) => { const same = [...list].filter(([n, t]) => other.get(n) === t).length; return same > 2 || (same > 0 && same === list.size); };
    // A season with the first one's names has none of its own.
    lists.push(list && !lists.some((l) => l && repeated(l)) ? list : null);
  }
  const given = new Map(); // borrowed name -> the seasons it is given in
  lists.forEach((list, x) => { for (const t of list?.values() ?? []) { if (!given.has(t)) given.set(t, new Set()); given.get(t).add(x); } });
  const all = new Map(); // IMDb's names in the whole series -> where
  titles.forEach((list, x) => list.forEach((t, i) => { if (t) { const k = t.toLowerCase(); if (!all.has(k)) all.set(k, []); all.get(k).push(`${x}:${i}`); } }));
  return (x, i) => {
    const theirs = titles[x][i];
    const name = lists[x]?.get(i + 1);
    if (!name || NUMBERED.test(name)) return cut(theirs);
    if (!theirs || alike(name, theirs) >= 0.7) return cut(name);
    // A list of another season's names, or one that counts differently.
    const elsewhere = all.get(name.toLowerCase());
    return given.get(name).size > 1 || (elsewhere && !elsewhere.includes(`${x}:${i}`)) ? cut(theirs) : cut(name);
  };
}

/** What a page open since before the seasons were MyAnimeList's understands: [season, episode, …] rows, and where each entry starts. */
function before(answer, id) {
  const rows = [], parts = [];
  let season = 0, from = 0, mine = 0, last = null;
  for (const s of answer.seasons) {
    if (!s.episodes) continue;
    if (!last || !(s.part > 1)) { season++; from = 0; }
    if (last && s.part > 1) parts.at(-1)[3] = from;
    s.episodes.forEach(([rating, votes, title, imdb], i) => rows.push([season, from + i + 1, rating, votes, title, imdb]));
    parts.push([Number(s.id), season, from, null, season]);
    if (s.id === id) mine = season;
    from += s.episodes.length;
    last = s;
  }
  return { found: true, imdb: answer.imdb, season: mine, title: answer.title, updatedAt: answer.updatedAt, episodes: rows, parts, ...(answer.partial && { partial: true }) };
}

export async function episodes(request, env, fetchImpl = fetch) {
  const params = new URL(request.url).searchParams;
  const id = params.get('id') ?? '';
  if (!/^\d{1,8}$/.test(id)) return json({ error: 'bad id' }, 400);
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'ratings are not configured on this server' }, 503);
  const base = `${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1`;
  const headers = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` };
  const get = async (path) => {
    const res = await fetchImpl(`${base}/${path}`, { headers, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(String(res.status));
    return res.json();
  };
  const save = async (table, body, conflict) => {
    try { await fetchImpl(`${base}/${table}?on_conflict=${conflict}`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json', prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(body), signal: AbortSignal.timeout(4000) }); } catch { /* it is read again next time */ }
  };
  const keep = (seconds) => ({ 'cache-control': `public, max-age=${Math.min(seconds, 3600)}, s-maxage=${seconds}` });
  const ctx = lookups(request, env, fetchImpl, Date.now() + 7500);
  try {
    const link = await seriesOf(id, get, ctx);
    if (!link) return json({ found: false }, 200, keep(21600));
    const { imdb } = link;
    // The database answers at most 1000 rows at a time, and long series have more (One Piece has over 1100).
    const readRows = async () => {
      const page = (at) => get(`imdb_episodes?parent=eq.${imdb}&select=season,episode,imdb,title,rating,votes&order=season.asc,episode.asc&limit=1000&offset=${at}`);
      const out = await page(0);
      if (out.length === 1000) for (const more of await Promise.all([1000, 2000, 3000, 4000].map(page))) out.push(...more);
      // The same episode under an old number and a new one: the one with more votes is the current one.
      const best = new Map();
      for (const r of out) if (!best.has(r.imdb) || (r.votes ?? 0) >= (best.get(r.imdb).votes ?? 0)) best.set(r.imdb, r);
      return out.filter((r) => !r.imdb || best.get(r.imdb) === r);
    };
    const [[series], rows, links] = await Promise.all([
      get(`imdb_series?imdb=eq.${imdb}&select=title,updated_at`), readRows(), get(`mal_imdb?imdb=eq.${imdb}&select=mal_id,season&order=mal_id.asc&limit=200`),
    ]);
    const hints = new Map(links.map((l) => [String(l.mal_id), l.season]));
    if (!hints.has(id)) hints.set(id, 0); // not on the link list: it gets what is its own, if anything
    const linked = [...hints.keys()];
    const main = linked.filter((x) => hints.get(x) !== 0);

    const naming = episodeNames(main.map(Number), { get, save, fetchImpl, until: Date.now() + 6500 });
    let { shows, rough } = await readShows(linked, ctx);
    let near = new Map(), names = new Map(), totals = new Map();
    /** Everything known so far, laid out. */
    const lay = () => arrange([...new Set([...main, ...shows.keys()])].map((x) => {
      const part = main.includes(x);
      const s = shows.get(x) ?? { id: x, title: null, altTitles: [], format: null, year: null, n: null, open: false };
      if (APART.has(s.format) || s.airing === 'NOT_YET_RELEASED' || s.airing === 'CANCELLED') return null;
      const n = s.n ?? (s.open ? null : totals.get(Number(x)) ?? null);
      return { ...s, id: Number(x), n, hint: hints.get(x) ?? null, part, near: new Set([...(near.get(x) ?? [])].map(Number)), names: names.get(Number(x)) };
    }).filter(Boolean), rows, series?.title);

    // Episodes that belong to nothing: a season or special the link list misses, found among the shows related to these.
    const first = lay();
    if (first.extras.some((e) => !e.show) || first.seasons.some((s) => !s.show) || !main.includes(id)) {
      try {
        const kin = await relatives(main, imdb, get, ctx);
        const more = await readShows(kin.found.filter((x) => !shows.has(x)), ctx);
        shows = new Map([...shows, ...more.shows]);
        near = kin.near;
        rough ||= more.rough || !kin.done;
      } catch { rough = true; } // the seasons themselves are known
    }
    let partial;
    ({ names, totals, partial } = await naming);
    const made = lay();
    const mine = (s) => String(s.show?.id) === id;
    if (!made.seasons.some((s) => s.rows) || !(links.some((l) => String(l.mal_id) === id) || made.seasons.some((s) => s.rows && mine(s)) || made.extras.some(mine))) {
      return json({ found: false }, 200, keep(rough ? 300 : 21600));
    }
    // The names of the seasons found this way, where there is time for it.
    const found = made.seasons.filter((s) => s.show && s.rows && !names.has(s.show.id)).map((s) => s.show.id);
    if (found.length) {
      const theirs = await episodeNames(found, { get, save, fetchImpl, until: ctx.until });
      for (const [x, list] of theirs.names) names.set(x, list);
      partial ||= theirs.partial;
    }
    await saveCards(ctx);

    const nameOf = namer(made.seasons, names);
    const bases = made.seasons.flatMap((s) => (s.show ? titlesOf(s.show) : []));
    const last = (list) => { const r = list.findLast(Boolean); return r.season * 10000 + r.episode; };
    const answer = {
      found: true, imdb, title: series?.title ?? null, updatedAt: series?.updated_at ?? null,
      // Every season in order: its MyAnimeList id and title (null: only IMDb has it), its number (null: it only has a name), which part
      // of the season it is, and [rating or null, votes, name, IMDb id] for every episode (null: not in this IMDb series).
      seasons: label(made.seasons, series?.title).map(({ show: s, rows: list, no, part, name, also }, x) => ({
        id: s ? String(s.id) : null, title: s?.title ?? null, n: s?.n ?? list?.length ?? null, no, part, name, also, ...(s?.open && { open: true }),
        episodes: list && list.map((r, i) => [r?.rating ?? null, r?.votes ?? 0, nameOf(x, i), r?.imdb ?? null]),
      })),
      // OVAs, specials and recaps, each after the season it is listed with.
      extras: made.extras.map((e) => ({
        id: e.show ? String(e.show.id) : null, title: e.show?.title ?? null, name: e.show?.title ? beyond(e.show.title, bases) || e.show.title : null,
        after: made.seasons.findLastIndex((s) => s.rows?.some(Boolean) && last(s.rows) < e.rows[0].season * 10000 + (e.rows[0].episode || 0)),
        episodes: e.rows.map((r) => [r.rating ?? null, r.votes ?? 0, r.title && !NUMBERED.test(r.title) ? cut(r.title) : null, r.imdb]),
      })),
      // More names are still being read: ask again soon.
      ...(partial && { partial: true }),
      ...(rough && { rough: true }),
    };
    return json(Number(params.get('v')) >= 8 ? answer : before(answer, id), 200, partial ? {} : keep(rough ? 300 : 21600));
  } catch {
    return json({ error: 'could not load the ratings' }, 502);
  }
}
