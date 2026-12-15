import { describe, expect, it } from 'vitest';
import { emptyWorkspace, mergeWorkspaces, newList, validateWorkspace } from '../shared/schema.js';
import { anime } from '../server/anime.js';
import { toShow } from '../src/lib/anilist.js';
import { pickSeeds, recommend } from '../src/lib/recommend.js';
import { shiftSeason } from '../src/lib/season.js';
import { initState, storeReducer } from '../src/lib/store.js';
import { tierReducer } from '../src/lib/tierState.js';

const show = (id, extra) => ({ id: String(id), title: `T${id}`, genres: ['Drama'], themes: [], ...extra });

describe('recommendations', () => {
  const list = tierReducer(tierReducer(newList(), { type: 'addItems', items: [{ id: '1', title: 'Fav', score: 10 }, { id: '2', title: 'Bad', score: 2 }] }), { type: 'autoFill' });
  it('seeds only from liked shows', () => {
    expect(pickSeeds(list).map((s) => s.id)).toEqual(['1']);
  });
  it('explains picks, excludes known shows and limits related entries', () => {
    const links = [{ seed: show(1), relations: [3, 4, 5, 6].map((i) => ({ type: 'SEQUEL', show: show(i) })), liked: [show(7), show(2)] }];
    const picks = recommend(pickSeeds(list), links, new Set(['1', '2']), 5);
    expect(picks.filter((p) => p.related)).toHaveLength(3);
    expect(picks.map((p) => p.show.id)).not.toContain('2');
    expect(picks[0].why[0]).toBe('Sequel to Fav (in your S tier)');
  });
});

describe('watchlist and dismissed', () => {
  it('stays removed after a merge and can be added again', () => {
    const ws = emptyWorkspace();
    const listId = Object.keys(ws.lists)[0];
    const run = (s, a, t) => storeReducer(s, { listId, ...a }, t);
    const t = Date.now();
    const added = run(initState(ws), { type: 'watch', id: '9', show: { title: 'X' } }, t);
    expect(() => validateWorkspace(added.ws)).not.toThrow();
    const removed = run(added, { type: 'watch', id: '9', remove: true }, t + 1);
    expect(mergeWorkspaces(removed.ws, added.ws).watchlist).toEqual({});
    const again = run(removed, { type: 'watch', id: '9', show: { title: 'X' } }, t + 2);
    expect(Object.keys(mergeWorkspaces(removed.ws, again.ws).watchlist)).toEqual(['9']);
  });
});

describe('seasons and details', () => {
  it('steps across years', () => {
    expect(shiftSeason({ season: 'FALL', year: 2026 }, 1)).toEqual({ season: 'WINTER', year: 2027 });
    expect(shiftSeason({ season: 'WINTER', year: 2026 }, -1)).toEqual({ season: 'FALL', year: 2025 });
  });
  it('never invents unknown values and skips shows without a MAL id', () => {
    expect(toShow({ idMal: null })).toBeNull();
    expect(toShow({ idMal: 1, title: { romaji: 'A' } })).toEqual({ id: '1', title: 'A', altTitles: [], genres: [], themes: [] });
  });
  it('validates the MAL facts endpoint', async () => {
    const req = (q) => new Request(`https://x.test/api/anime?id=${q}`);
    expect((await anime(req('1a'), {})).status).toBe(400);
    expect((await anime(req('1'), {})).status).toBe(503);
    const res = await anime(req('1'), { MAL_CLIENT_ID: 'k' }, async () => Response.json({ mean: 8, rank: 2, num_list_users: 3 }));
    expect(await res.json()).toEqual({ mean: 8, rank: 2, members: 3 });
    const longer = await anime(req('1'), { MAL_CLIENT_ID: 'k' }, async () => Response.json({ mean: 8, rank: 2, num_list_users: 3, average_episode_duration: 1410, num_episodes: 24 }));
    expect(await longer.json()).toEqual({ mean: 8, rank: 2, members: 3, duration: 24, episodes: 24 });
  });
});
