import { describe, expect, it } from 'vitest';
import { milestones, nextMilestone, stamp } from '../src/lib/milestones.js';
import { locate, placeEntries, placeWhole } from '../server/seasons.js';
import { bySeason, hereOf, seenTest } from '../src/lib/episodes.js';
import { englishName, episodeLine, mappingRows, unique } from '../scripts/imdb-sync.mjs';
import { anilistTitles, episodes, jikanTitles, kitsuStep } from '../server/episodes.js';
import { sanitizeItem } from '../shared/schema.js';
import { initState, storeReducer } from '../src/lib/store.js';
import { emptyWorkspace } from '../shared/schema.js';

describe('milestones', () => {
  it('uses quarters for a season and hundreds for a long show', () => {
    expect(milestones(28).map((m) => [m.at, m.label])).toEqual([[7, 'Quarter'], [14, 'Halfway'], [21, 'Three quarters'], [28, 'Finale']]);
    expect(milestones(1122, 487).slice(0, 3).map((m) => m.at)).toEqual([100, 200, 300]);
    expect(milestones(1122, 487).at(-1)).toEqual({ at: 1122, label: 'Finale' });
    expect(nextMilestone(1122, 487)).toEqual({ at: 500, label: '500 episodes' });
    // Still airing with no count: the next hundred.
    expect(nextMilestone(0, 1130)).toEqual({ at: 1200, label: '1200 episodes' });
    expect(milestones(2).map((m) => m.at)).toEqual([1, 2]);
  });

  it('dates milestones passed now, and leaves the date unknown for ones passed before tracking', () => {
    const now = 1000;
    expect(stamp({}, { episodes: 12, progress: 7 }, now)).toEqual({ 3: 0, 6: 0 });
    expect(stamp({ progress: 5, marks: { 3: 0 } }, { episodes: 12, progress: 6 }, now)).toEqual({ 3: 0, 6: 1000 });
    expect(stamp({ progress: 6, marks: { 3: 0, 6: 1000 } }, { episodes: 12, progress: 4 }, now)).toEqual({ 3: 0 });
  });

  it('keeps progress and its dates through the store and saving', () => {
    const ws = emptyWorkspace();
    const list = Object.values(ws.lists)[0];
    list.items['5'] = { id: '5', title: 'A', status: 'watching', score: 0, progress: 5, episodes: 12 };
    list.pool.push('5');
    const s = storeReducer(initState(ws), { type: 'malEntry', id: '5', byList: { [list.id]: { progress: 6 } } });
    const item = s.ws.lists[list.id].items['5'];
    expect(item.progress).toBe(6);
    expect(item.marks['6']).toBeGreaterThan(0);
    expect(sanitizeItem(item, '5')).toMatchObject({ progress: 6, episodes: 12, marks: item.marks });
  });
});

describe('spoilers', () => {
  const seasons = bySeason([[1, 1, 8, 10, 'a', 't1'], [1, 2, 8.5, 10, 'b', 't2'], [2, 1, 9, 10, 'c', 't3'], [2, 2, null, 0, 'd', 't4']]);
  it('counts watched episodes from the season MAL links to', () => {
    const seen = seenTest(seasons, { status: 'watching', progress: 1 }, 2);
    expect([seen(1, 2), seen(2, 1), seen(2, 2)]).toEqual([true, true, false]);
    expect(hereOf(seasons, { status: 'watching' }, seen)).toMatchObject({ season: 2, n: 1 });
  });
  it('counts from the start when MAL has the whole series as one entry', () => {
    const seen = seenTest(seasons, { status: 'watching', progress: 3 }, null);
    expect([seen(1, 1), seen(2, 1), seen(2, 2)]).toEqual([true, true, false]);
  });
  it('shows a finished season and hides everything for a show not started', () => {
    expect(seenTest(seasons, { status: 'completed' }, 1)(2, 1)).toBe(false);
    expect(seenTest(seasons, { status: 'completed' }, 1)(1, 2)).toBe(true);
    expect(seenTest(seasons, null, 1)(1, 1)).toBe(false);
  });
});

describe('seasons in parts', () => {
  // Attack on Titan: seasons 3 and 4 are several entries on MyAnimeList.
  const rows = [[1, 25], [2, 12], [3, 22], [4, 30]].flatMap(([s, n]) => Array.from({ length: n }, (_, i) => [s, i + 1, 9, 10, null, `t${s}.${i + 1}`]));
  const seasons = bySeason(rows);
  const parts = [[16498, 1, 0, null], [25777, 2, 0, null], [35760, 3, 0, 12], [38524, 3, 12, null], [40028, 4, 0, 16], [48583, 4, 16, 28], [51535, 4, 28, null]];
  const test = (item, season, items) => seenTest(seasons, item, season, parts, items);
  it('counts a later part from its own first episode', () => {
    const item = { id: '51535', status: 'watching', progress: 1 };
    const seen = test(item, 4);
    expect([seen(4, 28), seen(4, 29), seen(4, 30)]).toEqual([true, true, false]);
    expect(hereOf(seasons, item, seen)).toMatchObject({ season: 4, n: 29 });
  });
  it('a finished part does not give away the next one', () => {
    const seen = test({ id: '35760', status: 'completed' }, 3);
    expect([seen(3, 12), seen(3, 13), seen(4, 1)]).toEqual([true, false, false]);
    expect(test({ id: '38524', status: 'completed' }, 3)(3, 22)).toBe(true);
  });
  it('counts the other entries on the list, planned ones aside', () => {
    const items = { 38524: { id: '38524', status: 'completed' }, 40028: { id: '40028', status: 'watching', progress: 2 }, 48583: { id: '48583', status: 'plan_to_watch' } };
    const seen = test({ id: '16498', status: 'completed' }, 1, items);
    expect([seen(3, 22), seen(4, 2), seen(4, 3), seen(4, 17)]).toEqual([true, true, false, false]);
    expect(test(undefined, 4, items)(3, 22)).toBe(true); // looking at one not on the list
  });
  it('a special or film shows nothing of the series by itself', () => {
    const special = { id: '18397', status: 'completed' };
    expect(test(special, 0)(1, 1)).toBe(false);
    expect(test(special, 0, { 16498: { id: '16498', status: 'completed' } })(1, 25)).toBe(true);
  });
});

describe('where entries sit in IMDb seasons', () => {
  const size = (...n) => n.flatMap((count, i) => Array.from({ length: count }, (_, k) => ({ season: i + 1, episode: k + 1 })));
  const place = (entries, rows, open) => placeEntries(entries.map(([mal_id, season]) => ({ mal_id, season })), new Map(entries.map(([id, , n]) => [id, n])), rows, open).map((e) => [e.mal_id, e.season, e.from, e.to]);
  it('follows on in a season that is in parts', () => {
    expect(place([[3, 3, 12], [4, 3, 10], [1, 1, 25], [2, 2, 12]], size(25, 12, 22))).toEqual([[1, 1, 0, null], [2, 2, 0, null], [3, 3, 0, 12], [4, 3, 12, null]]);
  });
  it('gives a part its own season where IMDb has one', () => {
    expect(place([[1, 1, 13], [2, 1, 12]], size(13, 12))).toEqual([[1, 1, 0, null], [2, 2, 0, null]]); // Fate/Zero
    expect(place([[1, 1, 12], [2, 1, 12], [3, 2, 12], [4, 3, 13], [5, 3, 11]], size(12, 12, 12, 13, 11)).map((e) => e[1])).toEqual([1, 2, 3, 4, 5]); // Bungo Stray Dogs
    expect(place([[1, 1, 14], [2, 1, 12], [3, 1, 10], [4, 1, 24]], size(15, 12, 10, 24)).map((e) => e[1])).toEqual([1, 2, 3, 4]); // Ascendance of a Bookworm
    expect(place([[1, 3, 12], [2, 3, 0]], [...size(24, 23, 12), { season: 4, episode: 1 }]).map((e) => e[1])).toEqual([3, 4]); // announced
  });
  it('leaves out something else that is linked to the same season', () => {
    expect(place([[93, 1, 50], [94, 1, 50]], size(50)).map((e) => e[1])).toEqual([1, 0]); // Gundam SEED and SEED Destiny
    expect(place([[1, 1, 6], [2, 1, 26]], size(26)).map((e) => e[1])).toEqual([0, 1]);
  });
  it('runs a long entry on over the seasons IMDb has it in', () => {
    const rows = size(20, 21, 22);
    const [bleach] = placeEntries([{ mal_id: 269, season: 1 }], new Map([[269, 63]]), rows);
    expect(bleach).toEqual({ mal_id: 269, season: 1, from: 0, to: null, through: 3 });
    expect([locate(bleach, 20, rows), locate(bleach, 21, rows), locate(bleach, 63, rows), locate(bleach, 64, rows)]).toEqual([[1, 20], [2, 1], [3, 22], null]);
    const seasons = bySeason(rows.map((r) => [r.season, r.episode, 8, 1, null, null]));
    const seen = seenTest(seasons, { id: '269', status: 'watching', progress: 25 }, 1, [[269, 1, 0, null, 3]]);
    expect([seen(1, 20), seen(2, 5), seen(2, 6)]).toEqual([true, true, false]);
    expect(seenTest(seasons, { id: '269', status: 'completed' }, 1, [[269, 1, 0, null, 3]])(3, 22)).toBe(true);
    // The next season is another entry's: IMDb only misses episodes.
    expect(place([[1, 1, 25], [2, 2, 12]], size(5, 12))).toEqual([[1, 1, 0, null], [2, 2, 0, null]]);
  });
  it('places entries linked to the series without a season by their length', () => {
    const at = (list, rows, numbered) => placeWhole(list.map(([id]) => id), new Map(list), rows, numbered).map((e) => [e.mal_id, e.season, e.through]);
    expect(at([[21, 1100]], size(60, 80))).toEqual([[21, null, null]]); // One Piece: the whole series
    expect(at([[249, 167]], size(27, 27, 27, 18, 27, 20, 21, 26), [{ mal_id: 6811, season: 8 }])).toEqual([[249, 1, 7]]); // Inuyasha
    expect(at([[918, 201]], size(201, 51, 13, 51, 12), [{ mal_id: 9969, season: 5 }])).toEqual([[918, 1, 1]]); // Gintama
    expect(at([[35972, 51], [6702, 175], [22043, 102]], size(48, 48, 54, 25, 51, 39, 12, 51))).toEqual([[6702, 1, 4], [22043, 5, 7], [35972, 8, 8]]); // Fairy Tail
    expect(at([[39967, 20]], size(76), [{ mal_id: 36531, season: 1 }])).toEqual([[39967, 0, 0]]);
  });
  it('keeps to the list when IMDb misses episodes, or a part is still airing', () => {
    expect(place([[1, 1, 25], [2, 2, 12], [3, 3, 12], [4, 3, 10], [5, 4, 28]], size(25, 1, 5, 28)).map((e) => e[1])).toEqual([1, 2, 3, 3, 4]);
    expect(place([[1, 1, 12], [2, 1, 3]], size(24, 1), new Set([2]))).toEqual([[1, 1, 0, 12], [2, 1, 12, null]]);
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
});

describe('/api/episodes', () => {
  const env = { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'k' };
  const fake = (tables) => async (url) => {
    const table = new URL(url).pathname.split('/').pop();
    return new Response(JSON.stringify(tables[table] ?? []), { status: 200 });
  };
  it('returns the series with its episodes', async () => {
    const res = await episodes(new Request('https://x/api/episodes?id=40852'), env, fake({
      mal_imdb: [{ imdb: 'tt9679542', season: 2 }],
      imdb_series: [{ title: 'Dr. Stone', updated_at: '2026-12-14T00:00:00Z' }],
      imdb_episodes: [{ season: 0, episode: 1, rating: 7 }, { season: 1, episode: 1, imdb: 'tt1', title: 'Stone World', rating: 8.4, votes: 900 }],
    }));
    expect(await res.json()).toMatchObject({ found: true, season: 2, title: 'Dr. Stone', episodes: [[1, 1, 8.4, 900, 'Stone World', 'tt1']] });
  });
  it('says when a show is not linked, and refuses a bad id', async () => {
    expect(await (await episodes(new Request('https://x/api/episodes?id=1'), env, fake({}))).json()).toEqual({ found: false });
    expect((await episodes(new Request('https://x/api/episodes?id=abc'), env, fake({}))).status).toBe(400);
    expect((await episodes(new Request('https://x/api/episodes?id=1'), {}, fake({}))).status).toBe(503);
  });
});

describe('english episode names', () => {
  const eps = new Map([['tt1', {}]]);
  it('takes English names, preferring the language over the region', () => {
    expect(englishName('tt1\t1\tThe Fall\tUS\ten\t\\N\t\\N\t0', eps)).toEqual({ imdb: 'tt1', title: 'The Fall', rank: 0 });
    expect(englishName('tt1\t2\tThe Fall\tGB\t\\N\t\\N\t\\N\t0', eps)?.rank).toBe(2);
    expect(englishName('tt1\t3\tShukuteki\tJP\tja\t\\N\t\\N\t0', eps)).toBeNull();
    expect(englishName('tt9\t1\tOther\tUS\ten\t\\N\t\\N\t0', eps)).toBeNull();
  });
});

describe('English names from Jikan (when Kitsu is down)', () => {
  const page = (data, next = false) => new Response(JSON.stringify({ pagination: { has_next_page: next }, data }), { status: 200 });
  it('keeps English titles, skips ones that are only romaji or Japanese, and follows pages', async () => {
    const pages = [
      page([{ mal_id: 1, title: 'Fullmetal Alchemist', title_romanji: 'Hagane no Renkinjutsushi', title_japanese: '鋼の錬金術師' }, { mal_id: 2, title: 'Hajimari no Hi', title_romanji: 'Hajimari no Hi' }], true),
      page([{ mal_id: 3, title: 'City of Heresy', title_romanji: 'Jakyou no Machi' }]),
    ];
    const urls = [];
    const got = await jikanTitles(5114, async (url) => { urls.push(url); return pages.shift(); }, Date.now() + 5000);
    expect([...got]).toEqual([[1, 'Fullmetal Alchemist'], [3, 'City of Heresy']]);
    expect(urls[1]).toContain('page=2');
  });
  it('gives up quietly when Jikan fails', async () => {
    expect((await jikanTitles(1, async () => { throw new Error('down'); }, Date.now() + 5000)).size).toBe(0);
    expect((await jikanTitles(1, async () => new Response('{}', { status: 429 }), Date.now() + 5000)).size).toBe(0);
  });
  it('replaces IMDb names with the English ones in the answer, and keeps the rest', async () => {
    const env = { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'k' };
    const fake = async (url) => {
      if (url.includes('kitsu.io')) return new Response('{}', { status: 503 });
      if (url.includes('api.jikan.moe')) return page([{ mal_id: 1, title: 'English One', title_romanji: 'Romaji One' }]);
      const table = new URL(url).pathname.split('/').pop();
      const tables = { mal_imdb: url.includes('neq') ? [] : [{ imdb: 'tt1', season: 1 }], imdb_series: [{ title: 'Show' }], imdb_episodes: [{ season: 1, episode: 1, imdb: 'a', title: 'Romaji One', rating: 8, votes: 5 }, { season: 1, episode: 2, imdb: 'b', title: 'Two', rating: 9, votes: 5 }] };
      return new Response(JSON.stringify(tables[table] ?? []), { status: 200 });
    };
    const body = await (await episodes(new Request('https://x/api/episodes?id=5'), env, fake)).json();
    expect(body.episodes.map((e) => e[4])).toEqual(['English One', 'Two']);
  });
});

describe('English names from AniList streaming listings', () => {
  it('reads "Episode N - Title" and ignores the rest', async () => {
    const reply = { data: { Page: { media: [{ idMal: 5114, streamingEpisodes: [{ title: 'Episode 1 - Fullmetal Alchemist' }, { title: 'Episode 3 - City of Heresy' }, { title: 'Special' }, { title: 'Episode 4' }] }] } } };
    const got = await anilistTitles([5114], async () => new Response(JSON.stringify(reply), { status: 200 }), Date.now() + 5000);
    expect([...got.get(5114)]).toEqual([[1, 'Fullmetal Alchemist'], [3, 'City of Heresy']]);
  });
  it('gives nothing when AniList fails', async () => {
    expect((await anilistTitles([1], async () => { throw new Error('down'); }, Date.now() + 5000)).size).toBe(0);
  });
});

describe('long series', () => {
  it('reads every page of episodes, not just the first thousand', async () => {
    const all = Array.from({ length: 2300 }, (_, i) => ({ season: 1, episode: i + 1, imdb: `t${i}`, title: `E${i + 1}`, rating: 8, votes: 1 }));
    const env = { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'k' };
    const fake = async (url) => {
      const u = new URL(url);
      const table = u.pathname.split('/').pop();
      if (table !== 'imdb_episodes') return new Response(JSON.stringify(table === 'mal_imdb' ? (url.includes('neq') ? [] : [{ imdb: 'tt1', season: 1 }]) : []), { status: 200 });
      const at = Number(u.searchParams.get('offset') ?? 0);
      return new Response(JSON.stringify(all.slice(at, at + Math.min(1000, Number(u.searchParams.get('limit'))))), { status: 200 });
    };
    const body = await (await episodes(new Request('https://x/api/episodes?id=21'), env, fake)).json();
    expect(body.episodes).toHaveLength(2300);
  });
});

describe('English names from Kitsu', () => {
  const titles = (n) => ({ en_jp: `Romaji ${n}`, en_us: `English ${n}`, ja_jp: 'x' });
  const kitsuPage = (from, count, total) => new Response(JSON.stringify({ meta: { count: total }, data: Array.from({ length: count }, (_, i) => ({ attributes: { number: from + i, titles: titles(from + i) } })) }), { status: 200 });
  it('reads pages in order, saves the progress, and says when it is finished', async () => {
    const fetchImpl = async (url) => {
      if (url.includes('/mappings')) return new Response(JSON.stringify({ included: [{ id: '12' }] }), { status: 200 });
      const offset = Number(new URL(url).searchParams.get('page[offset]'));
      return kitsuPage(offset + 1, Math.min(20, 30 - offset), 30);
    };
    const first = await kitsuStep(21, {}, fetchImpl, Date.now() + 5000, 1);
    expect(first.state).toMatchObject({ kitsu_id: 12, next_offset: 20, done: false });
    expect(first.titles.get(1)).toBe('English 1');
    const second = await kitsuStep(21, first.state, fetchImpl, Date.now() + 5000, 4);
    expect(second.state.done).toBe(true);
    expect([...second.titles.keys()]).toEqual(Array.from({ length: 10 }, (_, i) => 21 + i));
  });
  it('ignores names that are only the romaji, and is done when Kitsu does not know the show', async () => {
    const romajiOnly = async (url) => (url.includes('/mappings') ? new Response(JSON.stringify({ included: [{ id: '5' }] }), { status: 200 })
      : new Response(JSON.stringify({ meta: { count: 1 }, data: [{ attributes: { number: 1, titles: { en_jp: 'Same', en_us: 'Same' } } }] }), { status: 200 }));
    expect((await kitsuStep(1, {}, romajiOnly, Date.now() + 5000, 1)).titles.size).toBe(0);
    const unknown = async () => new Response(JSON.stringify({ data: [], included: [] }), { status: 200 });
    expect((await kitsuStep(1, {}, unknown, Date.now() + 5000)).state.done).toBe(true);
  });
  it('fails quietly when Kitsu cannot be reached', async () => {
    expect((await kitsuStep(1, {}, async () => { throw new Error('down'); }, Date.now() + 5000)).failed).toBe(true);
  });
  it('uses saved names in the answer and keeps asking while some are missing', async () => {
    const env = { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'k' };
    const saved = [];
    const fake = async (url, init) => {
      if (init?.method === 'POST') { saved.push([url, init.body]); return new Response('', { status: 201 }); }
      if (url.includes('kitsu.io')) return new Response(JSON.stringify({ included: [{ id: '12' }], meta: { count: 1000000 }, data: [{ attributes: { number: 2, titles: titles(2) } }, ...Array.from({ length: 19 }, (_, i) => ({ attributes: { number: i + 3, titles: titles(i + 3) } }))] }), { status: 200 });
      const table = new URL(url).pathname.split('/').pop();
      const tables = {
        mal_imdb: url.includes('neq') ? [] : [{ imdb: 'tt1', season: 1 }], imdb_series: [{ title: 'Show' }],
        imdb_episodes: [{ season: 1, episode: 1, imdb: 'a', title: 'Romaji 1', rating: 8, votes: 5 }, { season: 1, episode: 2, imdb: 'b', title: 'Romaji 2', rating: 9, votes: 5 }],
        episode_titles: [{ mal_id: 7, episode: 1, title: 'Saved English 1' }], episode_title_state: [],
      };
      return new Response(JSON.stringify(tables[table] ?? []), { status: 200 });
    };
    const body = await (await episodes(new Request('https://x/api/episodes?id=7'), env, fake)).json();
    expect(body.episodes.map((e) => e[4])).toEqual(['Saved English 1', 'English 2']);
    expect(body.partial).toBe(true);
    expect(saved.some(([url]) => url.includes('episode_title_state'))).toBe(true);
  });
});

describe('names across seasons and parts', () => {
  it('keeps each season its own names, numbers later parts after earlier ones, and ignores repeated AniList lists', async () => {
    const env = { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'k' };
    const stored = [[1, 1, 'S1 One'], [1, 2, 'S1 Two'], [2, 1, 'S2 One'], [3, 1, 'S3 One'], [3, 2, 'S3 Two'], [4, 1, 'S3P2 One']];
    const fake = async (url, opts) => {
      if (url.includes('kitsu.io')) return new Response('{}', { status: 503 });
      if (url.includes('jikan')) return new Response('{}', { status: 503 });
      if (url.includes('anilist')) {
        const repeat = [{ title: 'Episode 1 - S1 One' }, { title: 'Episode 2 - S1 Two' }];
        return new Response(JSON.stringify({ data: { Page: { media: [{ idMal: 1, streamingEpisodes: repeat }, { idMal: 2, streamingEpisodes: repeat }] } } }), { status: 200 });
      }
      if (opts?.method === 'POST') return new Response('', { status: 201 });
      const table = new URL(url).pathname.split('/').pop();
      const tables = {
        mal_imdb: url.includes('neq') ? [{ mal_id: 1, season: 1 }, { mal_id: 3, season: 3 }, { mal_id: 4, season: 3 }] : [{ imdb: 'tt1', season: 2 }],
        imdb_series: [{ title: 'Show' }],
        episode_title_state: [1, 2, 3, 4].map((m) => ({ mal_id: m, kitsu_id: m, total: m === 3 ? 2 : 1, next_offset: 20, done: true })),
        episode_titles: stored.map(([mal_id, episode, title]) => ({ mal_id, episode, title })),
        imdb_episodes: [[1, 1], [1, 2], [2, 1], [2, 2], [3, 1], [3, 2], [3, 3]].map(([season, episode]) => ({ season, episode, imdb: `${season}${episode}`, title: `IMDb ${season}.${episode}`, rating: 8, votes: 1 })),
      };
      return new Response(JSON.stringify(tables[table] ?? []), { status: 200 });
    };
    const body = await (await episodes(new Request('https://x/api/episodes?id=2'), env, fake)).json();
    expect(body.episodes.map((e) => e[4])).toEqual(['S1 One', 'S1 Two', 'S2 One', 'IMDb 2.2', 'S3 One', 'S3 Two', 'S3P2 One']);
    expect(body.parts).toEqual([[1, 1, 0, null, 1], [2, 2, 0, null, 2], [3, 3, 0, 2, 3], [4, 3, 2, null, 3]]);
  });
});

describe('one entry for a whole series', () => {
  it('does not stretch season 1 to the length of all of it', async () => {
    const fake = async (url, opts) => {
      if (url.includes('anilist')) return Response.json({ data: { Page: { media: [{ idMal: 21, format: 'TV', status: 'RELEASING', episodes: null, nextAiringEpisode: { episode: 900 } }] } } });
      if (url.includes('kitsu.io') || url.includes('jikan')) return new Response('{}', { status: 503 });
      if (opts?.method === 'POST') return new Response('', { status: 201 });
      const table = new URL(url).pathname.split('/').pop();
      const tables = {
        mal_imdb: url.includes('neq') ? [] : [{ imdb: 'tt1', season: null }],
        imdb_series: [{ title: 'Long' }],
        imdb_episodes: [[1, 1], [1, 2], [2, 1]].map(([season, episode]) => ({ season, episode, imdb: `${season}${episode}`, title: 'x', rating: 8, votes: 1 })),
      };
      return Response.json(tables[table] ?? []);
    };
    const body = await (await episodes(new Request('https://x/api/episodes?id=21'), { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'k' }, fake)).json();
    expect(body.episodes.map((e) => [e[0], e[1]])).toEqual([[1, 1], [1, 2], [2, 1]]);
    expect(body.season).toBe(null);
  });
});

describe('repeated names', () => {
  it('keeps IMDb names where a borrowed name turns up in two seasons', async () => {
    const env = { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'k' };
    const fake = async (url, opts) => {
      if (url.includes('kitsu.io') || url.includes('jikan') || url.includes('anilist')) return new Response('{}', { status: 503 });
      if (opts?.method === 'POST') return new Response('', { status: 201 });
      const table = new URL(url).pathname.split('/').pop();
      const tables = {
        mal_imdb: url.includes('neq') ? [{ mal_id: 2, season: 2 }] : [{ imdb: 'tt1', season: 1 }],
        imdb_series: [{ title: 'Show' }],
        episode_title_state: [1, 2].map((m) => ({ mal_id: m, kitsu_id: m, total: 1, next_offset: 20, done: true })),
        episode_titles: [{ mal_id: 1, episode: 1, title: 'To You' }, { mal_id: 2, episode: 1, title: 'To You' }],
        imdb_episodes: [{ season: 1, episode: 1, imdb: 'a', title: 'IMDb 1.1', rating: 8, votes: 1 }, { season: 2, episode: 1, imdb: 'b', title: 'Beast Titan', rating: 9, votes: 1 }],
      };
      return new Response(JSON.stringify(tables[table] ?? []), { status: 200 });
    };
    const body = await (await episodes(new Request('https://x/api/episodes?id=1'), env, fake)).json();
    expect(body.episodes.map((e) => e[4])).toEqual(['IMDb 1.1', 'Beast Titan']);
  });
});

describe('seasons as long as MyAnimeList says', () => {
  it('adds the episodes and seasons IMDb lacks, without a rating', async () => {
    const { fillSeasons } = await import('../server/episodes.js');
    const rows = [{ season: 1, episode: 1, rating: 8 }, { season: 1, episode: 3, rating: 9 }, { season: 2, episode: 1, rating: 7 }];
    const got = fillSeasons(rows, [{ mal_id: 1, season: 1 }, { mal_id: 2, season: 2 }, { mal_id: 3, season: 2 }, { mal_id: 4, season: 3 }, { mal_id: 5, season: 0 }], new Map([[1, 3], [2, 2], [3, 1], [4, 2], [5, 9]]));
    expect(got.map((r) => `${r.season}:${r.episode}:${r.rating ?? '-'}`)).toEqual(['1:1:8', '1:2:-', '1:3:9', '2:1:7', '2:2:-', '2:3:-', '3:1:-', '3:2:-']);
  });
  it('counts aired episodes of an airing show and leaves films out', async () => {
    const { episodeCounts } = await import('../server/episodes.js');
    const reply = { data: { Page: { media: [{ idMal: 1, format: 'TV', episodes: 24, nextAiringEpisode: { episode: 6 } }, { idMal: 2, format: 'MOVIE', episodes: 1 }, { idMal: 3, format: 'TV', episodes: 12 }] } } };
    const got = await episodeCounts([1, 2, 3], async () => new Response(JSON.stringify(reply), { status: 200 }));
    expect([...got]).toEqual([[1, 5], [3, 12]]);
  });
});
