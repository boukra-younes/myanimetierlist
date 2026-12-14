import { describe, expect, it } from 'vitest';
import { kindOf, versionsOf } from '../src/lib/anilist.js';
import { emptyWorkspace } from '../shared/schema.js';
import { NO_PICK_FILTERS, filterPicks, shelves, taste } from '../src/lib/shelves.js';
import { initState, storeReducer } from '../src/lib/store.js';

const pick = (id, show, extra) => ({ show: { id: String(id), title: `T${id}`, genres: ['Drama'], ...show }, likedBy: [], related: false, why: [], score: 1, ...extra });

describe('for you', () => {
  const picks = Array.from({ length: 30 }, (_, i) => pick(i, { episodes: i % 2 ? 12 : 50, anilistScore: 60 + i, year: 1990 + i }, { related: i % 5 === 0 }));
  it('filters by mood, length, score, era and new stories', () => {
    expect(filterPicks(picks, { ...NO_PICK_FILTERS, mood: 'funny' })).toEqual([]);
    expect(filterPicks(picks, { ...NO_PICK_FILTERS, length: 'short', score: '85', era: '2010' }).map((p) => p.show.id)).toEqual(['25', '27', '29']);
    expect(filterPicks(picks, { ...NO_PICK_FILTERS, fresh: true })).toHaveLength(24);
  });
  it('never repeats a show across shelves and drops thin ones', () => {
    const rows = shelves(picks, [{ id: 'x', title: 'Nobody', weight: 1 }], ['Drama', 'Horror']);
    const ids = rows.flatMap((r) => r.items.map((p) => p.show.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(rows.every((r) => r.items.length >= 3)).toBe(true);
    expect(rows.map((r) => r.key)).not.toContain('genre-Horror');
  });
  it('weighs taste by how much each show is liked', () => {
    const links = [{ seed: { id: '1', genres: ['A'] } }, { seed: { id: '2', genres: ['B'] } }];
    expect(taste(links, [{ id: '1', weight: 1 }, { id: '2', weight: 0.5 }], 'genres')).toEqual([{ name: 'A', share: 1 }, { name: 'B', share: 0.5 }]);
  });
  it('keeps Plan to Watch off the board and on the watch-later shelf, and remembers removal', () => {
    let state = initState(emptyWorkspace());
    const id = Object.keys(state.ws.lists)[0];
    const planned = { id: '5', title: 'Later', status: 'plan_to_watch', score: 0 };
    state = storeReducer(state, { type: 'board', listId: id, action: { type: 'addItems', items: [planned] } });
    const load = () => { state = storeReducer(state, { type: 'malSync', items: [planned], targets: { [id]: ['plan_to_watch'] } }); };
    load();
    expect(state.ws.lists[id].items).toEqual({});
    expect(Object.keys(state.ws.watchlist)).toEqual(['5']);
    state = storeReducer(state, { type: 'watch', id: '5', remove: true });
    load();
    expect(state.ws.watchlist).toEqual({});
  });
});

describe('story or side', () => {
  const m = (format, ...edges) => ({ format, relations: { edges: edges.map(([relationType, f]) => ({ relationType, node: { type: 'ANIME', format: f } })) } });
  it('tells story movies, standalone films and side material apart', () => {
    expect(kindOf(m('TV'))).toBeUndefined();
    expect(kindOf(m('MOVIE', ['PREQUEL', 'TV']))).toBe('story');
    expect(kindOf(m('MOVIE', ['PARENT', 'TV'], ['SEQUEL', 'MOVIE']))).toBe('side');
    expect(kindOf(m('MOVIE'))).toBe('film');
    expect(kindOf(m('OVA'))).toBe('side');
  });
  it('keeps side material in its own shelf', () => {
    const picks = [1, 2, 3, 4, 5, 6].map((i) => pick(i, { story: i > 3 ? 'side' : undefined }));
    const rows = shelves(picks, [], []);
    expect(rows.map((r) => r.key)).toEqual(['top', 'side']);
    expect(rows[1].items.map((p) => p.show.id)).toEqual(['4', '5', '6']);
  });
});

describe('other versions', () => {
  const edge = (relationType, format) => ({ relationType, node: { type: 'ANIME', format, idMal: 7 } });
  it('links a movie and a season that tell the same story, and nothing else', () => {
    expect(versionsOf({ format: 'MOVIE', relations: { edges: [edge('ALTERNATIVE', 'TV')] } })).toEqual(['7']);
    expect(versionsOf({ format: 'TV', relations: { edges: [edge('SUMMARY', 'MOVIE')] } })).toEqual(['7']);
    expect(versionsOf({ format: 'TV', relations: { edges: [edge('ALTERNATIVE', 'TV')] } })).toEqual([]);
    expect(versionsOf({ format: 'MOVIE', relations: { edges: [edge('SEQUEL', 'TV')] } })).toEqual([]);
  });
});
