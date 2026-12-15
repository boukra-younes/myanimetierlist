// Daily copy of IMDb episode ratings for anime, into Supabase.
// Run by .github/workflows/imdb-ratings.yml. Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
//
// Sources:
// - IMDb non-commercial datasets (https://datasets.imdbws.com), refreshed by IMDb every day.
//   "Information courtesy of IMDb (https://www.imdb.com). Used with permission."
// - Fribb/anime-lists, which links MyAnimeList ids to IMDb ids and seasons.
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';

const MAPPING = 'https://raw.githubusercontent.com/Fribb/anime-lists/master/anime-list-full.json';
const IMDB = 'https://datasets.imdbws.com';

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

const cell = (v) => (v === '\\N' ? null : v);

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

/**
 * title.akas.tsv: titleId ordering title region language types attributes isOriginalTitle.
 * Returns { imdb, title, rank } for an English name of one of `episodes` (rank 0 is best), else null.
 */
export function englishName(line, episodes) {
  const [imdb, , title, region, language, , , original] = line.split('\t');
  if (!episodes.has(imdb) || !title) return null;
  if (language === 'en') return { imdb, title: title.slice(0, 300), rank: original === '1' ? 1 : 0 };
  if (language === '\\N' && ENGLISH_REGIONS.has(region)) return { imdb, title: title.slice(0, 300), rank: 2 };
  return null;
}

async function* lines(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const input = Readable.fromWeb(res.body).pipe(createGunzip());
  let first = true;
  for await (const line of createInterface({ input, crlfDelay: Infinity })) {
    if (first) { first = false; continue; } // header
    yield line;
  }
}

async function upsert(table, rows, conflict) {
  const base = process.env.SUPABASE_URL.replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  for (let i = 0; i < rows.length; i += 1000) {
    const res = await fetch(`${base}/rest/v1/${table}?on_conflict=${conflict}`, {
      method: 'POST',
      headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json', prefer: 'return=minimal,resolution=merge-duplicates' },
      body: JSON.stringify(rows.slice(i, i + 1000)),
    });
    if (!res.ok) throw new Error(`${table}: ${res.status} ${await res.text()}`);
  }
}

async function main() {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed');
  const mapping = mappingRows(await (await fetch(MAPPING)).json());
  const parents = new Set(mapping.map((r) => r.imdb));
  console.log(`${mapping.length} MAL entries link to ${parents.size} IMDb titles`);

  const episodes = new Map();
  for await (const line of lines(`${IMDB}/title.episode.tsv.gz`)) {
    const ep = episodeLine(line, parents);
    if (ep) episodes.set(ep.imdb, { ...ep, title: null, rating: null, votes: null });
  }
  console.log(`${episodes.size} episodes`);

  for await (const line of lines(`${IMDB}/title.ratings.tsv.gz`)) {
    const [tconst, rating, votes] = line.split('\t');
    const ep = episodes.get(tconst);
    if (ep) { ep.rating = Number(rating); ep.votes = Number(votes); }
  }

  const series = new Map();
  for await (const line of lines(`${IMDB}/title.basics.tsv.gz`)) {
    const tab = line.indexOf('\t');
    const tconst = line.slice(0, tab);
    const ep = episodes.get(tconst);
    if (!ep && !parents.has(tconst)) continue;
    const title = cell(line.split('\t')[2])?.slice(0, 300) ?? null;
    if (ep) ep.title = title; else series.set(tconst, title);
  }

  // IMDb's main title is often the Japanese one in romaji: an English alternative name wins when there is one.
  const english = new Map();
  for await (const line of lines(`${IMDB}/title.akas.tsv.gz`)) {
    const found = englishName(line, episodes);
    if (found && (!english.has(found.imdb) || found.rank < english.get(found.imdb).rank)) english.set(found.imdb, found);
  }
  for (const [imdb, found] of english) episodes.get(imdb).title = found.title;
  console.log(`${english.size} episodes have an English name`);

  // Only series IMDb lists episodes for: films and the rest have nothing to chart.
  const withEpisodes = new Set([...episodes.values()].map((e) => e.parent));
  const now = new Date().toISOString();
  await upsert('mal_imdb', mapping.filter((r) => withEpisodes.has(r.imdb)), 'mal_id');
  await upsert('imdb_series', [...withEpisodes].map((imdb) => ({ imdb, title: series.get(imdb) ?? null, updated_at: now })), 'imdb');
  await upsert('imdb_episodes', unique([...episodes.values()]), 'parent,season,episode');
  console.log(`Saved ${withEpisodes.size} series and ${episodes.size} episodes`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
