import { describe, expect, it } from 'vitest';
import { milestones, nextMilestone, stamp } from '../src/lib/milestones.js';
import { bySeason, hereOf, seenTest } from '../src/lib/episodes.js';
import { englishName, episodeLine, mappingRows, unique } from '../scripts/imdb-sync.mjs';
import { anilistScores, episodes, jikanStep } from '../server/episodes.js';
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

const env = { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'k' };
const ok = (body) => new Response(JSON.stringify(body), { status: 200 });

/** A fake network: the database tables given, Jikan answering from `shows` (MAL id -> { title, score, episodes }), AniList from `anilist`. */
function network({ tables = {}, shows = {}, anilist = {}, saved = [] }) {
  return async (url, opts) => {
    if (opts?.method === 'POST' && url.includes('anilist')) {
      const ids = JSON.parse(opts.body).variables.ids;
      return ok({ data: { Page: { media: ids.filter((i) => anilist[i]).map((i) => ({ idMal: i, averageScore: anilist[i] })) } } });
    }
    if (opts?.method === 'POST') { saved.push([url, JSON.parse(opts.body)]); return new Response('', { status: 201 }); }
    const about = /jikan.moe\/v4\/anime\/(\d+)$/.exec(url);
    if (about) { const s = shows[about[1]]; return s ? ok({ data: { title: s.title, title_english: s.title, score: s.score } }) : new Response('{}', { status: 404 }); }
    const eps = /anime\/(\d+)\/episodes\?page=(\d+)/.exec(url);
    if (eps) {
      const all = shows[eps[1]]?.episodes ?? [];
      const page = Number(eps[2]);
      return ok({ data: all.slice((page - 1) * 100, page * 100).map(([title, score], i) => ({ mal_id: (page - 1) * 100 + i + 1, title, score })), pagination: { has_next_page: all.length > page * 100 } });
    }
    const table = new URL(url).pathname.split('/').pop();
    const t = tables[table];
    return ok(typeof t === 'function' ? t(url) : t ?? []);
  };
}

describe('/api/episodes (MyAnimeList)', () => {
  it('gives each season its own episodes and names, scores out of 10, and the season scores', async () => {
    const saved = [];
    const fake = network({
      saved,
      tables: { mal_imdb: (url) => (url.includes('mal_id=eq') ? [{ imdb: 'tt1', season: 2 }] : [{ mal_id: 1, season: 1 }, { mal_id: 2, season: 2 }, { mal_id: 3, season: 3 }, { mal_id: 4, season: 3 }]) },
      shows: {
        1: { title: 'Show', score: 8.5, episodes: [['To You', 4.6], ['That Day', 4.5]] },
        2: { title: 'Show Season 2', score: 8.6, episodes: [['Beast Titan', 4.8], ["I'm Home", null]] },
        3: { title: 'Show Season 3', score: 8.6, episodes: [['Smoke Signal', 4.4]] },
        4: { title: 'Show Season 3 Part 2', score: 9.0, episodes: [['The Town', 4.9]] },
      },
      anilist: { 1: 84, 2: 85 },
    });
    const body = await (await episodes(new Request('https://x/api/episodes?id=2'), env, fake)).json();
    expect(body.found).toBe(true);
    expect(body.season).toBe(2);
    expect(body.episodes.map((e) => [e[0], e[1], e[2], e[4]])).toEqual([
      [1, 1, 9.2, 'To You'], [1, 2, 9, 'That Day'], [2, 1, 9.6, 'Beast Titan'], [2, 2, null, "I'm Home"], [3, 1, 8.8, 'Smoke Signal'], [4, 1, 9.8, 'The Town'],
    ]);
    expect(body.seasons.map((s) => [s.season, s.title, s.mal, s.anilist])).toEqual([[1, 'Show', 8.5, 8.4], [2, 'Show Season 2', 8.6, 8.5], [3, 'Show Season 3', 8.6, null], [4, 'Show Season 3 Part 2', 9, null]]);
    expect(saved.some(([url]) => url.includes('mal_episodes'))).toBe(true);
  });
  it('uses what the database has without asking Jikan, and a show alone when no series is linked', async () => {
    let jikan = 0;
    const base = network({ tables: {
      mal_imdb: [],
      mal_episode_state: [{ mal_id: 9, title: 'Alone', mal_score: 7.9, next_page: 2, done: true, updated_at: new Date().toISOString() }],
      mal_episodes: [{ mal_id: 9, episode: 1, title: 'Pilot', score: 4 }],
    } });
    const fake = (url, opts) => { if (url.includes('jikan')) jikan++; return base(url, opts); };
    const body = await (await episodes(new Request('https://x/api/episodes?id=9'), env, fake)).json();
    expect(jikan).toBe(0);
    expect(body.episodes).toEqual([[1, 1, 8, 0, 'Pilot', 9]]);
    expect(body.seasons[0]).toMatchObject({ season: 1, title: 'Alone', mal: 7.9 });
  });
  it('reads long seasons a page at a time and says when it is not finished', async () => {
    const fake = network({ tables: { mal_imdb: [] }, shows: { 5: { title: 'Long', score: 8, episodes: Array.from({ length: 250 }, (_, i) => [`E${i + 1}`, 4]) } } });
    const step1 = await jikanStep(5, undefined, fake, Date.now() + 5000);
    expect(step1.episodes).toHaveLength(100);
    expect(step1.state).toMatchObject({ next_page: 2, done: false, title: 'Long', mal_score: 8 });
    const step3 = await jikanStep(5, { ...step1.state, next_page: 3 }, fake, Date.now() + 5000);
    expect(step3.episodes).toHaveLength(50);
    expect(step3.state.done).toBe(true);
  });
  it('answers errors plainly', async () => {
    expect((await episodes(new Request('https://x/api/episodes?id=abc'), env, network({}))).status).toBe(400);
    expect((await episodes(new Request('https://x/api/episodes?id=1'), {}, network({}))).status).toBe(503);
    expect(await (await episodes(new Request('https://x/api/episodes?id=1'), env, async (url) => (url.includes('jikan') ? new Response('{}', { status: 404 }) : network({ tables: { mal_imdb: [] } })(url)))).json()).toEqual({ found: false });
  });
  it('gives no AniList scores when AniList fails', async () => {
    expect((await anilistScores([1], async () => { throw new Error('down'); }, Date.now() + 5000)).size).toBe(0);
  });
});
