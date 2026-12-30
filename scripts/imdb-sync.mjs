// Daily copy of IMDb episode ratings for anime, into Supabase.
// Run by .github/workflows/imdb-ratings.yml. Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
//
// Sources:
// - IMDb non-commercial datasets (https://datasets.imdbws.com), refreshed by IMDb every day.
//   "Information courtesy of IMDb (https://www.imdb.com). Used with permission."
// - Fribb/anime-lists, which links MyAnimeList ids to IMDb ids and seasons.
//
// The list links every season to the first one's series, but IMDb has some as a series of their own (Bleach: Thousand-Year Blood War).
// So animated series from Asia that nobody linked are kept too, with everything they are called, to be found by name.
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { nameKey } from '../shared/nameKey.js';

const MAPPING = 'https://raw.githubusercontent.com/Fribb/anime-lists/master/anime-list-full.json';
const IMDB = 'https://datasets.imdbws.com';
const ROOM = 300000; // episodes of series nobody linked; the best known ones first

/** MAL id -> IMDb series (and season, where the list knows it). */
export function mappingRows(entries) {
  const rows = [];
  for (const e of entries) {
    const imdb = Array.isArray(e.imdb_id) ? e.imdb_id[0] : e.imdb_id;
    if (!Number.isInteger(e.mal_id) || typeof imdb !== 'string' || !/^tt\d+$/.test(imdb)) continue;
    const season = Number.isInteger(e.season?.tvdb) ? e.season.tvdb : Number.isInteger(e.season?.tmdb) ? e.season.tmdb : null;
    rows.push({ mal_id: e.mal_id, imdb, season });
  }
  return rows;
}

const cell = (v) => (v === '\\N' || v === undefined ? null : v);
/** Not longer than the database needs it, and never cut through the middle of a character: it would refuse that. */
const cut = (text, length = 300) => text.slice(0, length).toWellFormed();
const year = (v) => (/^\d{4}$/.test(v ?? '') ? Number(v) : null);
const idOf = (line) => line.slice(0, line.indexOf('\t'));

/**
 * title.basics.tsv: tconst titleType primaryTitle originalTitle isAdult startYear endYear runtimeMinutes genres.
 * { imdb, title, year, until, names, linked } for one of the `linked` titles and for any other animated series, else null.
 */
export function seriesLine(line, linked) {
  const known = linked.has(idOf(line));
  if (!known && !/^tt\d+\ttv(?:Mini)?Series\t/.test(line)) return null;
  const [imdb, , title, original, adult, from, to, , genres] = line.split('\t');
  if (!known && (adult === '1' || !(genres ?? '').split(',').includes('Animation'))) return null;
  return { imdb, title: cell(title) && cut(title), year: year(from), until: year(to), names: new Set([title, original].filter(cell)), linked: known, asian: false };
}

/** title.episode.tsv: tconst parentTconst seasonNumber episodeNumber */
export function episodeLine(line, parents) {
  const [tconst, parent, s, e] = line.split('\t');
  if (!parents.has(parent)) return null;
  if (cell(s) === null || cell(e) === null) return null;
  const season = Number(s), episode = Number(e);
  if (!Number.isInteger(season) || !Number.isInteger(episode) || season < 0 || episode < 0) return null;
  return { imdb: tconst, parent, season, episode };
}

/** One row per season and episode number; IMDb sometimes lists a double. The rated one wins. */
export function unique(rows) {
  const out = new Map();
  for (const r of rows) {
    const key = `${r.parent}:${r.season}:${r.episode}`;
    const old = out.get(key);
    if (!old || (r.votes ?? 0) > (old.votes ?? 0)) out.set(key, r);
  }
  return [...out.values()];
}

const ENGLISH_REGIONS = new Set(['US', 'GB', 'CA', 'AU']);
const ASIAN = new Set(['JP', 'CN', 'KR', 'TW', 'HK', 'ja', 'ko', 'zh', 'cmn', 'yue']); // regions and languages

/**
 * title.akas.tsv: titleId ordering title region language types attributes isOriginalTitle.
 * Returns { imdb, title, rank } for an English name of one of `episodes` (rank 0 is best), else null.
 */
export function englishName(line, episodes) {
  if (!episodes.has(idOf(line))) return null;
  const [imdb, , title, region, language, , , original] = line.split('\t');
  if (!title) return null;
  if (language === 'en') return { imdb, title: cut(title), rank: original === '1' ? 1 : 0 };
  if (language === '\\N' && ENGLISH_REGIONS.has(region)) return { imdb, title: cut(title), rank: 2 };
  return null;
}

/** The same file, for a series (`series`: Map of id -> what seriesLine gave): another of its names, and whether it has one in Asia. */
export function addName(line, series) {
  const s = series.get(idOf(line));
  if (!s) return;
  const [, , title, region, language] = line.split('\t');
  if (ASIAN.has(region) || ASIAN.has(language)) s.asian = true;
  // Letters MyAnimeList has no names in are no use.
  if (title && !/[^\P{L}\p{Script=Latin}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}ー]/u.test(title)) s.names.add(title);
}

/** Its names the way they are compared, at most forty of them. */
export const keysOf = (names) => [...new Set([...names].map((n) => cut(nameKey(n), 120)).filter(Boolean))].slice(0, 40);

/**
 * The series to keep, out of `series` (Map) with these `episodes`: every linked one with episodes, and those from Asia that somebody
 * rated, the ones with the most votes first, as long as they have no more than `room` episodes together. A Set of ids.
 */
export function chosen(series, episodes, room = ROOM) {
  const size = new Map(), votes = new Map();
  for (const e of episodes) {
    size.set(e.parent, (size.get(e.parent) ?? 0) + 1);
    votes.set(e.parent, (votes.get(e.parent) ?? 0) + (e.votes ?? 0));
  }
  const keep = new Set([...size.keys()].filter((id) => !series.has(id) || series.get(id).linked));
  let left = room;
  for (const id of [...size.keys()].filter((x) => !keep.has(x) && series.get(x).asian && votes.get(x) > 0).sort((a, b) => votes.get(b) - votes.get(a))) {
    if (size.get(id) > left) continue;
    keep.add(id);
    left -= size.get(id);
  }
  return keep;
}

/** Copies everything. `env` and `fetchImpl` are only given by the tests. */
export async function sync({ env = process.env, fetchImpl = fetch, log = console.log, now = new Date().toISOString() } = {}) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed');
  const base = `${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1`;
  const headers = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` };

  async function* lines(file) {
    const res = await fetchImpl(`${IMDB}/${file}.tsv.gz`);
    if (!res.ok) throw new Error(`${file}: ${res.status}`);
    const input = Readable.fromWeb(res.body).pipe(createGunzip());
    let first = true;
    for await (const line of createInterface({ input, crlfDelay: Infinity })) {
      if (first) { first = false; continue; } // header
      yield line;
    }
  }
  async function upsert(table, rows, conflict) {
    for (let i = 0; i < rows.length; i += 1000) {
      const res = await fetchImpl(`${base}/${table}?on_conflict=${conflict}`, {
        method: 'POST', headers: { ...headers, 'content-type': 'application/json', prefer: 'return=minimal,resolution=merge-duplicates' },
        body: JSON.stringify(rows.slice(i, i + 1000).map((r) => ({ ...r, updated_at: now }))),
      });
      if (!res.ok) throw new Error(`${table}: ${res.status} ${await res.text()}`);
    }
  }
  /** Takes away what this run did not write: episodes under a number they no longer have, links that were dropped. */
  async function sweep(table, written) {
    const old = `${base}/${table}?updated_at=lt.${encodeURIComponent(now)}`;
    const res = await fetchImpl(`${old}&select=updated_at&limit=1`, { headers: { ...headers, prefer: 'count=exact' } });
    const count = Number(/\/(\d+)$/.exec(res.headers.get('content-range') ?? '')?.[1] ?? NaN);
    if (!res.ok || Number.isNaN(count)) throw new Error(`${table}: could not count the old rows (${res.status})`);
    // So many at once would be a file that came incomplete, and not IMDb's housekeeping.
    if (count > Math.max(100, written * 0.1)) { log(`${table}: ${count} rows are not in the new data. Left as they are.`); return; }
    if (count) {
      const done = await fetchImpl(old, { method: 'DELETE', headers: { ...headers, prefer: 'return=minimal' } });
      if (!done.ok) throw new Error(`${table}: ${done.status} ${await done.text()}`);
    }
    log(`${table}: ${written} rows written, ${count} old ones removed`);
  }

  const mapping = mappingRows(await (await fetchImpl(MAPPING)).json());
  const linked = new Set(mapping.map((r) => r.imdb));
  log(`${mapping.length} MAL entries link to ${linked.size} IMDb titles`);

  const series = new Map();
  for await (const line of lines('title.basics')) {
    const s = seriesLine(line, linked);
    if (s) series.set(s.imdb, s);
  }
  for (const imdb of linked) if (!series.has(imdb)) series.set(imdb, { imdb, title: null, year: null, until: null, names: new Set(), linked: true, asian: false });

  const episodes = new Map();
  for await (const line of lines('title.episode')) {
    const ep = episodeLine(line, series);
    if (ep) episodes.set(ep.imdb, { ...ep, title: null, year: null, rating: null, votes: null });
  }
  for await (const line of lines('title.ratings')) {
    const ep = episodes.get(idOf(line));
    if (!ep) continue;
    const [, rating, votes] = line.split('\t');
    ep.rating = Number(rating);
    ep.votes = Number(votes);
  }
  for await (const line of lines('title.basics')) {
    const ep = episodes.get(idOf(line));
    if (!ep) continue;
    const [, , title, , , from] = line.split('\t');
    ep.title = cell(title) && cut(title);
    ep.year = year(from);
  }

  // IMDb's main title is often the Japanese one in romaji: an English alternative name wins when there is one.
  const english = new Map();
  for await (const line of lines('title.akas')) {
    addName(line, series);
    const found = englishName(line, episodes);
    if (found && (!english.has(found.imdb) || found.rank < english.get(found.imdb).rank)) english.set(found.imdb, found);
  }
  for (const [imdb, found] of english) episodes.get(imdb).title = found.title;

  // Only series IMDb lists episodes for: films and the rest have nothing to chart.
  const keep = chosen(series, episodes.values());
  const rows = unique([...episodes.values()].filter((e) => keep.has(e.parent)));
  const own = [...keep].filter((id) => !linked.has(id)).length;
  log(`${rows.length} episodes of ${keep.size} series, ${own} of them linked to nothing`);
  const links = mapping.filter((r) => keep.has(r.imdb));
  await upsert('mal_imdb', links, 'mal_id');
  await upsert('imdb_series', [...keep].map((id) => { const s = series.get(id); return { imdb: id, title: s.title, year: s.year, until: s.until, keys: keysOf(s.names) }; }), 'imdb');
  await upsert('imdb_episodes', rows, 'parent,season,episode');
  await sweep('imdb_episodes', rows.length);
  await sweep('imdb_series', keep.size);
  await sweep('mal_imdb', links.length);
}

if (import.meta.url === `file://${process.argv[1]}`) sync().catch((e) => { console.error(e); process.exit(1); });
