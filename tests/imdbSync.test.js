import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { addName, chosen, englishName, episodeLine, keysOf, mappingRows, seriesLine, sync, unique } from '../scripts/imdb-sync.mjs';
import { nameKey } from '../shared/nameKey.js';

const N = '\\N';
const tsv = (...cells) => cells.map((c) => c ?? N).join('\t');

describe('names compared as plain text', () => {
  const same = (...names) => expect(new Set(names.map(nameKey)).size, names.join(' = ')).toBe(1);
  it('is one name however it is written', () => {
    same('Natsume Yuujinchou', 'Natsume Yûjinchô', 'Natsume Yūjin-chō', 'NATSUME YUJINCHO');
    same('Lupin the 3rd Part 2', 'Lupin the Third: Part II', 'Lupin The Third Part Two');
    same('Ace of the Diamond', 'Ace of Diamond');
    same('Overlord II', 'Overlord 2nd Season', 'Overlord: Season 2');
    same('HUNTER×HUNTER', 'Hunter x Hunter');
    same('Captain Tsubasa (2001)', 'Captain Tsubasa', 'Captain Tsubasa (TV)');
    same('Kono Subarashii Sekai ni Shukufuku wo!', "Kono subarashii sekai ni shukufuku o");
    same('BLEACH 千年血戦篇', 'BLEACH　千年血戦篇', 'Bleach 千年血戦篇');
    same('Tokyo Ghoul √A', 'Tokyo Ghoul Root A');
  });
  it('tells others apart', () => {
    const keys = ['Tokyo Ghoul', 'Tokyo Ghoul √A', 'Tokyo Ghoul:re', 'Tokyo Ghoul:re 2', 'Overlord', 'Overlord III', '86', 'X', 'C'].map(nameKey);
    expect(new Set(keys).size).toBe(keys.length);
    expect(nameKey('!!')).toBe('');
    expect(nameKey(null)).toBe('');
  });
});

describe('IMDb sync', () => {
  it('reads the MAL to IMDb list, with seasons', () => {
    expect(mappingRows([
      { mal_id: 40852, imdb_id: ['tt9679542'], season: { tvdb: 2, tmdb: 2 } },
      { mal_id: 21, imdb_id: ['tt0388629'] },
      { mal_id: 1, imdb_id: 'bad' }, { imdb_id: ['tt1'] },
    ])).toEqual([{ mal_id: 40852, imdb: 'tt9679542', season: 2 }, { mal_id: 21, imdb: 'tt0388629', season: null }]);
  });
  it('keeps only episodes of known series, numbered', () => {
    const parents = new Set(['tt9']);
    expect(episodeLine('tt1\ttt9\t2\t5', parents)).toEqual({ imdb: 'tt1', parent: 'tt9', season: 2, episode: 5 });
    expect(episodeLine('tt1\ttt8\t2\t5', parents)).toBeNull();
    expect(episodeLine('tt1\ttt9\t\\N\t\\N', parents)).toBeNull();
  });
  it('keeps one row per episode number, the most voted', () => {
    const rows = unique([{ parent: 'p', season: 1, episode: 1, votes: 3, imdb: 'a' }, { parent: 'p', season: 1, episode: 1, votes: 9, imdb: 'b' }]);
    expect(rows.map((r) => r.imdb)).toEqual(['b']);
  });
  it('takes English episode names, preferring the language over the region', () => {
    const eps = new Map([['tt1', {}]]);
    expect(englishName('tt1\t1\tThe Fall\tUS\ten\t\\N\t\\N\t0', eps)).toEqual({ imdb: 'tt1', title: 'The Fall', rank: 0 });
    expect(englishName('tt1\t2\tThe Fall\tGB\t\\N\t\\N\t\\N\t0', eps)?.rank).toBe(2);
    expect(englishName('tt1\t3\tShukuteki\tJP\tja\t\\N\t\\N\t0', eps)).toBeNull();
    expect(englishName('tt9\t1\tOther\tUS\ten\t\\N\t\\N\t0', eps)).toBeNull();
  });
  it('reads every animated series, and what is linked whatever it is', () => {
    const linked = new Set(['tt1']);
    const line = (id, type, genres, adult = '0') => tsv(id, type, 'Bleach: Thousand-Year Blood War', 'Bleach: Sennen Kessen-hen', adult, '2022', '2024', '24', genres);
    expect(seriesLine(line('tt2', 'tvSeries', 'Action,Animation'), linked)).toEqual({
      imdb: 'tt2', title: 'Bleach: Thousand-Year Blood War', year: 2022, until: 2024, names: new Set(['Bleach: Thousand-Year Blood War', 'Bleach: Sennen Kessen-hen']), linked: false, asian: false,
    });
    expect(seriesLine(line('tt2', 'tvMiniSeries', 'Animation'), linked)?.imdb).toBe('tt2');
    expect(seriesLine(line('tt1', 'tvMovie', null), linked)?.linked).toBe(true);
    for (const other of [line('tt2', 'tvSeries', 'Drama'), line('tt2', 'tvSeries', null), line('tt2', 'tvEpisode', 'Animation'), line('tt2', 'movie', 'Animation'), line('tt2', 'tvSeries', 'Animation', '1')]) expect(seriesLine(other, linked)).toBeNull();
    expect(seriesLine(tsv('tt3', 'tvSeries', 'X', 'X', '0', null, null, null, 'Animation'), linked)).toMatchObject({ year: null, until: null });
  });
  it('collects what a series is called, and whether it is from Asia', () => {
    const series = new Map([['tt2', { names: new Set(['Bleach']), asian: false }], ['tt3', { names: new Set(), asian: false }]]);
    addName(tsv('tt2', '1', 'BLEACH 千年血戦篇', 'JP', null, 'imdbDisplay', null, '0'), series);
    addName(tsv('tt2', '2', 'Блич', 'RU', null, null, null, '0'), series);
    addName(tsv('tt2', '3', 'Bleach', 'US', 'en', null, null, '0'), series);
    addName(tsv('tt3', '1', 'Some Cartoon', 'US', null, null, null, '0'), series);
    addName(tsv('tt4', '1', 'Unknown', 'JP', null, null, null, '0'), series);
    expect([...series.get('tt2').names]).toEqual(['Bleach', 'BLEACH 千年血戦篇']);
    expect([series.get('tt2').asian, series.get('tt3').asian]).toEqual([true, false]);
    expect(keysOf(series.get('tt2').names)).toEqual(['bleach', 'bleach千年血戦篇']);
    // Cut in the middle of a character, it would be no text any more.
    const [long] = keysOf([`${'吉'.repeat(119)}𠮷野家`]);
    expect([long.length, long.isWellFormed()]).toEqual([120, true]);
  });
  it('keeps every linked series, and of the others the best known ones there is room for', () => {
    const series = new Map([['a', { linked: true }], ['b', { asian: true }], ['c', { asian: true }], ['d', { asian: true }], ['e', { asian: false }], ['f', { asian: true }]]);
    const eps = (parent, n, votes) => Array.from({ length: n }, () => ({ parent, votes }));
    const all = [...eps('a', 5, null), ...eps('b', 3, 10), ...eps('c', 4, 90), ...eps('d', 2, 5), ...eps('e', 2, 500), ...eps('f', 2, null)];
    expect([...chosen(series, all, 100)].sort()).toEqual(['a', 'b', 'c', 'd']);
    expect([...chosen(series, all, 6)].sort()).toEqual(['a', 'c', 'd']); // b's three do not fit any more, d's two do
  });

  // The whole thing, on a few lines of every file.
  const files = {
    'title.basics': [
      tsv('tt10', 'tvSeries', 'Bleach', 'Bleach', '0', '2004', '2012', '24', 'Action,Animation'),
      tsv('tt20', 'tvSeries', 'Bleach: Thousand-Year Blood War', 'Bleach: Sennen Kessen-hen', '0', '2022', null, '24', 'Action,Animation'),
      tsv('tt30', 'tvSeries', 'A Cartoon', 'A Cartoon', '0', '2010', null, '24', 'Animation'),
      tsv('tt40', 'tvSeries', 'A Drama', 'A Drama', '0', '2010', null, '24', 'Drama'),
      tsv('tt11', 'tvEpisode', 'Shinigami ni natchatta hi', 'Shinigami ni natchatta hi', '0', '2004', null, '24', 'Animation'),
      tsv('tt21', 'tvEpisode', 'Chi no Ame', 'Chi no Ame', '0', '2022', null, '24', 'Animation'),
      tsv('tt31', 'tvEpisode', 'Pilot', 'Pilot', '0', '2010', null, '24', 'Animation'),
    ],
    'title.episode': [tsv('tt11', 'tt10', '1', '1'), tsv('tt21', 'tt20', '1', '1'), tsv('tt31', 'tt30', '1', '1'), tsv('tt41', 'tt40', '1', '1'), tsv('tt12', 'tt10', null, null)],
    'title.ratings': [tsv('tt10', '8.2', '100000'), tsv('tt11', '7.7', '2000'), tsv('tt21', '9.4', '9000'), tsv('tt31', '7.0', '50'), tsv('tt41', '6.0', '50')],
    'title.akas': [
      tsv('tt11', '1', 'The Day I Became a Shinigami', 'US', 'en', null, null, '0'), tsv('tt20', '1', 'BLEACH 千年血戦篇', 'JP', null, null, null, '0'),
      tsv('tt21', '1', 'The Blood Warfare', 'US', null, null, null, '0'), tsv('tt30', '1', 'Un dessin', 'FR', null, null, null, '0'),
    ],
  };
  const list = [{ mal_id: 269, imdb_id: ['tt10'], season: { tvdb: 1 } }, { mal_id: 41467, imdb_id: ['tt10'], season: { tvdb: 17 } }, { mal_id: 5, imdb_id: ['tt99'] }];
  function run({ old = 0, fail } = {}) {
    const calls = [], logs = [];
    const fetchImpl = async (url, opts) => {
      const u = new URL(url);
      if (u.hostname === 'raw.githubusercontent.com') return new Response(JSON.stringify(list));
      if (u.hostname === 'datasets.imdbws.com') {
        const name = u.pathname.slice(1, -'.tsv.gz'.length);
        if (name === fail) return new Response('no', { status: 503 });
        return new Response(gzipSync(['header', ...files[name], ''].join('\n')));
      }
      const table = u.pathname.split('/').pop();
      if (!opts.method) return new Response('[]', { status: 200, headers: { 'content-range': old ? `0-0/${old}` : '*/0' } });
      calls.push({ table, method: opts.method, query: Object.fromEntries(u.searchParams), rows: opts.body ? JSON.parse(opts.body) : null });
      return new Response(null, { status: opts.method === 'DELETE' ? 204 : 201 });
    };
    const done = sync({ env: { SUPABASE_URL: 'https://db/', SUPABASE_SERVICE_ROLE_KEY: 'k' }, fetchImpl, log: (t) => logs.push(t), now: '2026-12-30T06:17:00.000Z' });
    return { done, calls, logs };
  }

  it('writes the linked series, and those from Asia nobody linked, with their names and years', async () => {
    const { done, calls } = run();
    await done;
    const of = (table) => calls.filter((c) => c.table === table && c.method === 'POST').flatMap((c) => c.rows);
    const at = '2026-12-30T06:17:00.000Z';
    expect(of('mal_imdb')).toEqual([{ mal_id: 269, imdb: 'tt10', season: 1, updated_at: at }, { mal_id: 41467, imdb: 'tt10', season: 17, updated_at: at }]);
    expect(of('imdb_series')).toEqual([
      { imdb: 'tt10', title: 'Bleach', year: 2004, until: 2012, keys: ['bleach'], updated_at: at },
      { imdb: 'tt20', title: 'Bleach: Thousand-Year Blood War', year: 2022, until: null, keys: ['bleachthosandyearblodwar', 'bleachsennenkessenhen', 'bleach千年血戦篇'], updated_at: at },
    ]);
    expect(of('imdb_episodes')).toEqual([
      { imdb: 'tt11', parent: 'tt10', season: 1, episode: 1, title: 'The Day I Became a Shinigami', year: 2004, rating: 7.7, votes: 2000, updated_at: at },
      { imdb: 'tt21', parent: 'tt20', season: 1, episode: 1, title: 'The Blood Warfare', year: 2022, rating: 9.4, votes: 9000, updated_at: at },
    ]);
    expect(calls.map((c) => c.query.on_conflict)).toEqual(['mal_id', 'imdb', 'parent,season,episode']);
  });
  it('removes what is no longer on IMDb, after everything is written', async () => {
    const { done, calls } = run({ old: 3 });
    await done;
    expect(calls.map((c) => `${c.method} ${c.table}`)).toEqual(['POST mal_imdb', 'POST imdb_series', 'POST imdb_episodes', 'DELETE imdb_episodes', 'DELETE imdb_series', 'DELETE mal_imdb']);
    expect(calls.at(-1).query).toEqual({ updated_at: 'lt.2026-12-30T06:17:00.000Z' });
  });
  it('removes nothing when much of the data would go, or a file could not be read', async () => {
    const many = run({ old: 5000 });
    await many.done;
    expect(many.calls.some((c) => c.method === 'DELETE')).toBe(false);
    expect(many.logs.join('\n')).toContain('Left as they are');
    const broken = run({ old: 3, fail: 'title.akas' });
    await expect(broken.done).rejects.toThrow('title.akas: 503');
    expect(broken.calls).toEqual([]);
  });
});
