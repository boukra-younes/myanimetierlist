import { describe, expect, it } from 'vitest';
import { milestones, nextMilestone, stamp } from '../src/lib/milestones.js';
import { bySeason, hereOf, seenTest } from '../src/lib/episodes.js';
import { mappingRows } from '../scripts/series-sync.mjs';
import { anilistScores, episodes } from '../server/episodes.js';
import { build, getEpisodeRatings } from '../src/lib/malEpisodes.js';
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

describe('series links', () => {
  it('reads which MyAnimeList entries are seasons of one series', () => {
    expect(mappingRows([
      { mal_id: 40852, imdb_id: ['tt9679542'], season: { tvdb: 2, tmdb: 2 } },
      { mal_id: 21, imdb_id: ['tt0388629'] },
      { mal_id: 1, imdb_id: 'bad' }, { imdb_id: ['tt1'] },
    ])).toEqual([{ mal_id: 40852, imdb: 'tt9679542', season: 2 }, { mal_id: 21, imdb: 'tt0388629', season: null }]);
  });
});

const env = { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'k' };
const ok = (body) => new Response(JSON.stringify(body), { status: 200 });

describe('/api/episodes: the seasons of a series', () => {
  it('lists the seasons in order, without specials, with AniList scores', async () => {
    const fake = async (url, opts) => {
      if (url.includes('anilist')) return ok({ data: { Page: { media: JSON.parse(opts.body).variables.ids.map((i) => ({ idMal: i, averageScore: 80 + i })) } } });
      if (url.includes('mal_id=eq')) return ok([{ imdb: 'tt1', season: 2 }]);
      expect(url).toContain('season=gt.0');
      return ok([{ mal_id: 1 }, { mal_id: 2 }, { mal_id: 3 }, { mal_id: 4 }]);
    };
    expect(await (await episodes(new Request('https://x/api/episodes?id=2'), env, fake)).json()).toEqual({ malId: 2, entries: [1, 2, 3, 4], anilist: { 1: 81, 2: 82, 3: 83, 4: 84 } });
  });
  it('gives the show alone when no series is linked, and refuses a bad id', async () => {
    const fake = async (url) => (url.includes('anilist') ? new Response('', { status: 500 }) : ok([]));
    expect(await (await episodes(new Request('https://x/api/episodes?id=9'), env, fake)).json()).toEqual({ malId: 9, entries: [9], anilist: {} });
    expect((await episodes(new Request('https://x/api/episodes?id=abc'), env, fake)).status).toBe(400);
  });
  it('gives no AniList scores when AniList fails', async () => {
    expect(await anilistScores([1], async () => { throw new Error('down'); })).toEqual({});
  });
});

describe('MyAnimeList episode scores', () => {
  const series = { malId: 2, entries: [1, 2, 3], anilist: { 1: 84 } };
  it('gives each entry its own column, names and scores out of 10, and the season scores', () => {
    const read = new Map([
      [1, { title: 'Show', score: 8.5, episodes: [{ n: 1, title: 'To You', score: 4.6 }, { n: 2, title: 'That Day', score: null }] }],
      [2, { title: 'Show Season 2', score: 8.6, episodes: [{ n: 1, title: 'Beast Titan', score: 4.8 }] }],
      [3, { title: 'Movie', score: 7, episodes: [] }],
    ]);
    const got = build(series, read, false);
    expect(got.season).toBe(2);
    expect(got.episodes).toEqual([[1, 1, 9.2, 0, 'To You', 1], [1, 2, null, 0, 'That Day', 1], [2, 1, 9.6, 0, 'Beast Titan', 2]]);
    expect(got.seasons.map((s) => [s.season, s.title, s.mal, s.anilist])).toEqual([[1, 'Show', 8.5, 8.4], [2, 'Show Season 2', 8.6, null]]);
    expect(got.partial).toBeUndefined();
  });
  it('reads the asked show first and says when more seasons are still coming', async () => {
    const asked = [];
    const real = globalThis.fetch;
    globalThis.fetch = async (url) => {
      if (url.startsWith('/api/episodes')) return ok(series);
      asked.push(url);
      const about = /anime\/(\d+)$/.exec(url);
      if (about) return ok({ data: { title: `Show ${about[1]}`, score: 8 } });
      const id = /anime\/(\d+)\/episodes/.exec(url)[1];
      return ok({ data: [{ mal_id: 1, title: `E1 of ${id}`, score: 4 }], pagination: { has_next_page: false } });
    };
    try {
      const updates = [];
      const done = await getEpisodeRatings(2, (d) => updates.push(d));
      expect(asked[0]).toContain('/anime/2');
      expect(updates[0].partial).toBe(true);
      expect(updates[0].seasons.map((s) => s.mal_id)).toEqual([2]);
      expect(done.seasons.map((s) => s.mal_id)).toEqual([1, 2, 3]);
      expect(done.partial).toBeUndefined();
    } finally { globalThis.fetch = real; }
  }, 20000);
});

describe('MyAnimeList episode scores with an old server answer', () => {
  it('reads the show alone when the answer has no season list', async () => {
    const real = globalThis.fetch;
    globalThis.fetch = async (url) => {
      if (url.startsWith('/api/episodes')) return ok({ found: false });
      if (/anime\/\d+$/.test(url)) return ok({ data: { title: 'Alone', score: 7 } });
      return ok({ data: [{ mal_id: 1, title: 'Pilot', score: 3 }], pagination: { has_next_page: false } });
    };
    try {
      const done = await getEpisodeRatings(77);
      expect(done.episodes).toEqual([[1, 1, 6, 0, 'Pilot', 77]]);
    } finally { globalThis.fetch = real; }
  }, 20000);
});
