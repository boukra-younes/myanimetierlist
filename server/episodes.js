// IMDb's episode ratings for the series a MyAnimeList show belongs to. GET /api/episodes?id=MAL_ID&v=9
// IMDb's data is copied from its datasets once a day (scripts/imdb-sync.mjs); it is public, so no login is needed.
//
// The seasons are MyAnimeList's: every entry with its own episodes, counted from 1. Which of IMDb's episodes those are is worked
// out in align.js, what is a season and what an extra in seasons.js, seasons that IMDb has as another series are found in
// elsewhere.js, and what they are all called in labels.js.
import { cardsFor, countCards, graphFor, lookups, saveCards } from './graph.js';
import { json } from './http.js';
import { NUMBERED, alike } from './align.js';
import { elsewhere, isSpecial, strangers } from './elsewhere.js';
import { beside, label, numberIn, titlesOf } from './labels.js';
import { malFacts } from './malFacts.js';
import { episodeNames } from './names.js';
import { airedAfter, arrange, isSide, usualLength } from './seasons.js';

const APART = new Set(['MOVIE', 'MUSIC']); // not episodes of anything
const NOT_THEIRS = new Set(['ALTERNATIVE', 'SUMMARY', 'SPIN_OFF', 'COMPILATION', 'CONTAINS', 'SOURCE', 'ADAPTATION']); // related, but another series
const CHAIN = new Set(['SEQUEL', 'PREQUEL']);
const BESIDE = new Set(['SPIN_OFF', 'ALTERNATIVE']); // another series that IMDb may still count with this one (Digimon Tamers)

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

/**
 * The IMDb series a show belongs to: { imdb } or null. The one it is linked to, else that of a show it follows or belongs to, else one
 * with its very name (`named`).
 */
async function seriesOf(id, { get, readRows, ctx }) {
  const [link] = await get(`mal_imdb?mal_id=eq.${id}&select=imdb,season`);
  if (link) return link;
  const seen = new Set([id]);
  let level = [id];
  for (let round = 0; round < 3 && level.length; round++) {
    const { records } = await graphFor(level, ctx);
    const edges = [...records.values()].flatMap((r) => r.e).filter(([type, other]) => !NOT_THEIRS.has(type) && !seen.has(other));
    const near = [...new Set(edges.map((e) => e[1]))].slice(0, 50);
    if (!near.length) break;
    for (const other of near) seen.add(other);
    const links = await get(`mal_imdb?mal_id=in.(${near.join(',')})&select=mal_id,imdb,season`);
    const found = near.map((x) => links.find((l) => String(l.mal_id) === x)).filter(Boolean);
    const best = found.find((l) => l.season !== 0) ?? found[0];
    if (best) return best;
    level = [...new Set(edges.filter(([type]) => CHAIN.has(type)).map((e) => e[1]))];
  }
  const show = (await readShows([id], ctx)).shows.get(id);
  const own = show && !APART.has(show.format) && (await elsewhere([{ ...show, id: Number(id), strict: true, side: isSpecial(show) }], { get, readRows })).get(Number(id));
  return own ? { imdb: own.imdb, named: !own.extra } : null;
}

/**
 * Shows related to a series' entries `ids` that the link list does not have in it. { found: Map id -> is it a sequel or prequel?,
 * near: Map id -> ids it is related to, far: ids of spin-offs, done: all of it could be read }.
 */
async function relatives(ids, imdb, get, ctx) {
  const found = new Map();
  const near = new Map(ids.map((id) => [id, new Set()]));
  const known = new Set(ids);
  const far = new Set();
  let level = ids, done = true;
  for (let round = 0; round < 3 && level.length; round++) {
    if (Date.now() > ctx.until - 1500) { done = false; break; }
    const { records, missing } = await graphFor(level.slice(0, 50), ctx);
    if (missing.length) done = false;
    const fresh = new Map();
    for (const [id, { e }] of records) {
      for (const [type, other, format] of e) {
        if (BESIDE.has(type) && format === 'TV') far.add(other);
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
    for (const [id, chain] of fresh) { known.add(id); found.set(id, chain); }
    level = [...fresh].filter(([, chain]) => chain).map(([id]) => id);
  }
  return { found, near, far: [...far].filter((id) => !known.has(id)).slice(0, 50), done };
}

/**
 * What is known of these shows: Map id -> { id, title, altTitles, format, year, n, duration, open }, with the episodes MyAnimeList counts, and
 * only those that have aired for a show on air. Films and what is not out yet are left out. `rough`: some could not be looked up.
 */
async function readShows(ids, ctx) {
  const { env, fetchImpl, until } = ctx;
  const cards = await cardsFor(ids, ctx);
  await countCards(cards, ctx);
  const gone = new Set(); // MyAnimeList does not have it either
  const out = new Map();
  for (const [id, c] of cards) out.set(id, { id, title: c.title, altTitles: c.altTitles, format: c.format ?? null, year: c.year ?? null, n: c.episodes ?? null, duration: c.duration ?? null, airing: c.airing ?? null });
  // AniList does not know some of them.
  await Promise.all(ids.filter((id) => !out.has(id)).slice(0, env.MAL_CLIENT_ID ? 12 : 0).map(async (id) => {
    const { facts, status } = await malFacts(id, env, fetchImpl, Math.max(500, Math.min(2500, until - Date.now()))).catch(() => ({}));
    if (facts) out.set(id, { id, title: facts.title ?? null, altTitles: [], format: facts.format ?? null, year: facts.year ?? null, n: facts.episodes ?? null, duration: facts.duration ?? null, airing: facts.airing ?? null });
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

const SHORT = new Set(['OVA', 'SPECIAL']);
const ratedIn = (rows) => (rows ?? []).filter((r) => r?.rating != null).length;
const missing = (rows) => (rows ?? []).filter((r) => !r).length;
const namesOf = (show) => [show.title, ...(show.altTitles ?? [])].filter(Boolean);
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

const aired = (s) => !APART.has(s.format) && s.airing !== 'NOT_YET_RELEASED' && s.airing !== 'CANCELLED';

/**
 * All there is to know of the series a show is in (`link`, see seriesOf): IMDb's title (`series`) and episodes (`rows`), the shows, what
 * the link list and the relations say of them, and the names of the episodes. `rough`: something could not be read, `partial`: more
 * names are still being read.
 */
async function gather(id, { imdb, named }, { get, save, readRows, fetchImpl }, ctx) {
  const [[series], rows, links] = await Promise.all([
    get(`imdb_series?imdb=eq.${imdb}&select=title,updated_at,keys`), readRows(imdb), get(`mal_imdb?imdb=eq.${imdb}&select=mal_id,season&order=mal_id.asc&limit=200`),
  ]);
  const hints = new Map(links.map((l) => [String(l.mal_id), l.season])); // the season the link list has; 0: a special
  const listed = new Set(hints.keys());
  // Not on the link list: under its own name it is a season like the others, by its relatives it gets what is its own, if anything.
  if (!listed.has(id)) hints.set(id, named ? null : 0);
  const main = [...hints.keys()].filter((x) => hints.get(x) !== 0);

  const naming = episodeNames(main.map(Number), { get, save, fetchImpl, until: Date.now() + 6500 });
  // With the sequels and specials that the link list misses: they are related to the ones it has.
  const [known, kin] = await Promise.all([
    readShows([...hints.keys()], ctx),
    relatives(main.length ? main : [...hints.keys()], imdb, get, ctx).catch(() => ({ found: new Map(), near: new Map(), far: [], done: false })),
  ]);
  const more = await readShows([...kin.found.keys()].filter((x) => !known.shows.has(x)), ctx);
  const all = {
    id, imdb, series, rows, hints, listed, main, kin, shows: new Map([...known.shows, ...more.shows]), sole: !links.some((l) => l.season !== 0),
    rough: known.rough || more.rough || !kin.done, names: new Map(), totals: new Map(), partial: false,
  };
  // Spin-offs that IMDb may count with it are only read when it has a season there is nothing for.
  if (kin.far.length && lay(all).seasons.some((s) => !s.show)) {
    try {
      const theirs = new Set((await get(`mal_imdb?mal_id=in.(${kin.far.join(',')})&select=mal_id,imdb`)).filter((l) => l.imdb !== imdb).map((l) => String(l.mal_id)));
      const beside = await readShows(kin.far.filter((x) => !all.shows.has(x) && !theirs.has(x)), ctx);
      for (const [x, s] of beside.shows) all.shows.set(x, { ...s, far: true });
    } catch { all.rough = true; }
  }
  return { ...all, ...await naming };
}

/** The shows of a series with the episodes this IMDb title has for them (see arrange). */
function lay({ series, rows, hints, main, kin, shows, sole, names, totals }) {
  const title = [series?.title].filter(Boolean);
  // Nobody linked any of them: what the open show follows, or what follows it, is as good as itself, and the titles say which season.
  const part = (s) => main.includes(s.id) || (sole && kin.found.get(s.id) && !isSide(s, title));
  const hint = (s) => { const n = sole && s.title && part(s) ? numberIn(s.title, title) : null; return n && rows.some((r) => r.season === n) ? n : hints.get(s.id) ?? null; };
  const list = [...new Set([...main, ...shows.keys()])].map((x) => shows.get(x) ?? { id: x, title: null, altTitles: [], format: null, year: null, n: null, open: false });
  return arrange(list.filter(aired).map((s) => ({
    ...s, id: Number(s.id), n: s.n ?? (s.open ? null : totals.get(Number(s.id)) ?? null), hint: hint(s), part: part(s), next: !!kin.found.get(s.id),
    near: new Set([...(kin.near.get(s.id) ?? [])].map(Number)), names: names.get(Number(s.id)),
  })), rows, series?.title);
}

/** Is a season worth a line without any ratings? */
const real = ({ title, format, n, open }) => title && !SHORT.has(format) && (open || n === null || n > (format === 'TV' ? 3 : 5));

/**
 * The seasons and extras of a series (`all`, see gather), with what IMDb has under another title, and without what it has nothing of:
 * { seasons, extras, alone: the open show has a title to itself there and is no part of this series }. Null: nothing to show.
 */
async function complete(all, tools) {
  const { id, imdb, series, hints, listed, kin, shows } = all;
  let { seasons, extras } = lay(all);
  // The link list has a few shows in a series that is not theirs: IMDb rates no episode of them there, and their names have nothing in common.
  const stray = (show) => !!show.title && hints.get(String(show.id)) !== 0 && !kin.found.has(String(show.id))
    && strangers(namesOf(show), [series?.title, ...(series?.keys ?? []), ...seasons.flatMap((s) => (s.show && s.show.id !== show.id ? namesOf(s.show) : []))]);
  seasons = seasons.filter((s) => !s.show || ratedIn(s.rows) || !stray(s.show));

  // What has no ratings here, or hardly any, may have them under a title of its own.
  const lost = seasons.filter((s) => s.show && (ratedIn(s.rows) <= (s.rows?.length ?? 0) * 0.2 || missing(s.rows) > s.rows.length * 0.3));
  // Where many are missing, IMDb may have those as another series of the same name (the first 18 episodes of Ranma ½).
  const short = seasons.filter((s) => s.show && !s.show.open && missing(s.rows) > 5 && !lost.includes(s));
  const rivals = seasons.filter((s) => s.show && s.rows && !lost.includes(s)).map((s) => s.show);
  const own = [series?.title, ...rivals.flatMap(titlesOf)].filter(Boolean);
  const length = usualLength(rivals.length ? rivals : lost.map((s) => s.show));
  // And so may the shows that are nowhere in it: sequels, specials, and the open one.
  const has = new Set([...seasons, ...extras].map((s) => String(s.show?.id)));
  const others = [...shows.values()].filter((s) => !has.has(s.id) && !s.far && s.title && aired(s)).map((s) => {
    const theirs = kin.found.has(s.id) || (listed.has(s.id) && !stray(s));
    const side = theirs && isSide(s, own, length);
    const next = theirs && !side && (kin.found.get(s.id) || listed.has(s.id));
    return { ...s, id: Number(s.id), hint: hints.get(s.id) ?? null, side, next, strict: !next && !side };
  }).filter((s) => s.side || s.next || String(s.id) === id);
  const sought = [...lost.map((s) => ({ ...s.show, gap: missing(s.rows) })), ...short.map((s) => ({ ...s.show, gap: missing(s.rows), kept: true, strict: true })), ...others];
  const found = sought.length ? await elsewhere(sought, { ...tools, except: imdb, bases: own, rivals }).catch(() => { all.rough = true; return new Map(); }) : new Map();

  for (const s of [...lost, ...short]) {
    const it = found.get(s.show.id);
    if (it?.fills) {
      const here = s.rows.filter(Boolean);
      s.rows = (it.rows.at(-1).year ?? 0) <= (here.at(-1).year ?? 0) ? [...it.rows, ...here] : [...here, ...it.rows];
    } else if (it && ratedIn(it.rows) > ratedIn(s.rows) && (!s.rows || missing(it.rows) <= Math.max(missing(s.rows), it.rows.length * 0.2))) Object.assign(s, { rows: it.rows, from: it.imdb, fromTitle: it.title });
  }
  let alone = null;
  for (const show of others) {
    const it = found.get(show.id);
    const entry = { show, rows: it?.rows ?? null, from: it?.imdb, fromTitle: it?.title };
    if (show.side) { if (it) extras.push(entry); continue; }
    if (!show.next) { if (it) alone = entry; continue; }
    const at = airedAfter(seasons, show);
    // Without ratings only a sequel like the seasons before it, which nobody calls a special.
    const like = seasons.slice(0, at).some((s) => s.rows && (!s.show || s.show.format === show.format));
    if (it || (real(show) && !listed.has(String(show.id)) && like)) seasons.splice(at, 0, entry);
  }
  if (alone) return { seasons: [alone], extras: [], alone };

  for (const s of seasons) if (!ratedIn(s.rows)) s.rows = null;
  seasons = seasons.filter((s) => s.rows || real(s.show));
  const mine = (s) => String(s.show?.id) === id;
  // Only the special has ratings: it is what there is to show.
  if (!seasons.some((s) => s.rows) && extras.some(mine)) [seasons, extras] = [extras.filter(mine), extras.filter((e) => !mine(e))];
  if (!seasons.some(mine) && !extras.some(mine)) {
    const show = shows.get(id);
    if (!listed.has(id) || (show && stray(show))) return null;
    // IMDb has nothing of the open show: said in a line of its own, after the seasons.
    if (show && aired(show)) seasons.push({ show: { ...show, id: Number(id) }, rows: null, aside: true });
  }
  return seasons.some((s) => s.rows) || extras.length ? { seasons, extras } : null;
}

/** What the page gets of a series (`all`, see gather) and its seasons (`made`, see complete). */
function answerOf({ imdb, series, names, partial, rough }, { seasons, extras, alone }) {
  const title = alone ? alone.fromTitle : series?.title;
  const nameOf = namer(seasons, names);
  const bases = seasons.flatMap((s) => (s.show ? titlesOf(s.show) : []));
  const last = (list) => { const r = list.findLast(Boolean); return r.season * 10000 + r.episode; };
  /** The season a special is listed with: IMDb's order, or when it aired. */
  const after = (e) => (e.from ? airedAfter(seasons.filter((s) => !s.aside), e.show) - 1
    : seasons.findLastIndex((s) => !s.from && s.rows?.some(Boolean) && last(s.rows) < e.rows[0].season * 10000 + (e.rows[0].episode || 0)));
  return {
    found: true, imdb: alone?.from ?? imdb, title: title ?? null, updatedAt: series?.updated_at ?? null,
    // Every season in order: its MyAnimeList id and title (null: only IMDb has it), its number (null: it only has a name), which part
    // of the season it is, [rating or null, votes, name, IMDb id] for every episode (null: IMDb has no ratings for it), and `from`:
    // the IMDb title those come from, where it is another than the series'. `aside`: the open show, which is no season of it.
    seasons: label(seasons, title).map(({ show: s, rows: list, no, part, name, also }, x) => ({
      id: s ? String(s.id) : null, title: s?.title ?? null, n: s?.n ?? list?.length ?? null, no, part, name, also, ...(s?.open && { open: true }), ...(seasons[x].aside && { aside: true }),
      ...(seasons[x].from && !alone && { from: { imdb: seasons[x].from, title: seasons[x].fromTitle } }),
      episodes: list && list.map((r, i) => [r?.rating ?? null, r?.votes ?? 0, nameOf(x, i), r?.imdb ?? null]),
    })),
    // OVAs, specials and recaps, each after the season it is listed with.
    extras: extras.map((e) => ({
      id: e.show ? String(e.show.id) : null, title: e.show?.title ?? null, name: e.show?.title ? beside(e.show.title, bases) : null, after: after(e),
      ...(e.from && { from: { imdb: e.from, title: e.fromTitle } }),
      episodes: e.rows.map((r) => [r?.rating ?? null, r?.votes ?? 0, r?.title && !NUMBERED.test(r.title) ? cut(r.title) : null, r?.imdb ?? null]),
    })).sort((x, y) => x.after - y.after),
    ...(partial && { partial: true }), // more names are still being read: ask again soon
    ...(rough && { rough: true }),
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
  /** All of a series' episodes. The database answers at most 1000 rows at a time, and long series have more (One Piece has over 1100). */
  const readRows = async (imdb) => {
    const page = (at) => get(`imdb_episodes?parent=eq.${imdb}&select=season,episode,imdb,title,rating,votes,year&order=season.asc,episode.asc&limit=1000&offset=${at}`);
    const out = await page(0);
    if (out.length === 1000) for (const more of await Promise.all([1000, 2000, 3000, 4000].map(page))) out.push(...more);
    // The same episode under an old number and a new one: the one with more votes is the current one.
    const best = new Map();
    for (const r of out) if (!best.has(r.imdb) || (r.votes ?? 0) >= (best.get(r.imdb).votes ?? 0)) best.set(r.imdb, r);
    return out.filter((r) => !r.imdb || best.get(r.imdb) === r);
  };
  const keep = (seconds) => ({ 'cache-control': `public, max-age=${Math.min(seconds, 3600)}, s-maxage=${seconds}` });
  const ctx = lookups(request, env, fetchImpl, Date.now() + 7500);
  try {
    const tools = { get, save, readRows, fetchImpl };
    const link = await seriesOf(id, { get, readRows, ctx });
    if (!link) return json({ found: false }, 200, keep(21600));
    const all = await gather(id, link, tools, ctx);
    const made = await complete(all, tools);
    if (!made) return json({ found: false }, 200, keep(all.rough ? 300 : 21600));
    // The names of the seasons found under another title, where there is time for it.
    const unnamed = made.seasons.filter((s) => s.show && s.rows && !all.names.has(s.show.id)).map((s) => s.show.id);
    if (unnamed.length) {
      const theirs = await episodeNames(unnamed, { get, save, fetchImpl, until: ctx.until });
      for (const [x, list] of theirs.names) all.names.set(x, list);
      all.partial ||= theirs.partial;
    }
    await saveCards(ctx);
    const answer = answerOf(all, made);
    return json(Number(params.get('v')) >= 8 ? answer : before(answer, id), 200, all.partial ? {} : keep(all.rough ? 300 : 21600));
  } catch {
    return json({ error: 'could not load the ratings' }, 502);
  }
}
