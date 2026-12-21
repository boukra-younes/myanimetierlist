// Daily copy of which MyAnimeList entries are seasons of the same series, into Supabase (table mal_imdb).
// The episode ratings use it to put a show's seasons side by side. Run by .github/workflows/series-links.yml.
// Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
//
// Source: Fribb/anime-lists, which links MyAnimeList ids to a series id (IMDb's) and a season number.

const MAPPING = 'https://raw.githubusercontent.com/Fribb/anime-lists/master/anime-list-full.json';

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
  await upsert('mal_imdb', mapping, 'mal_id');
  console.log(`Saved ${mapping.length} MyAnimeList entries`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
