import { describe, expect, it } from 'vitest';
import { emptyWorkspace, mergeWorkspaces, newList, validateWorkspace } from '../shared/schema.js';
import { NO_FILTERS, filterItems } from '../src/lib/filters.js';
import { toDetails } from '../src/lib/mal.js';
import { initState, storeReducer } from '../src/lib/store.js';
import { tierReducer } from '../src/lib/tierState.js';

const items = [
  { id: '1', title: 'Beta', status: 'completed', score: 9, genres: ['Drama'], year: 2001 },
  { id: '2', title: 'Alpha', status: 'watching', score: 0, altTitles: ['Zed'] },
  { id: '3', title: 'Gamma', status: 'completed', score: 6 },
];
const filled = () => tierReducer(tierReducer(newList(), { type: 'addItems', items }), { type: 'autoFill' });
const ids = (l, q, f = {}, sort = 'title') => filterItems(l, q, { ...NO_FILTERS, ...f }, sort).map((i) => i.id);

describe('library filters', () => {
  it('searches titles, alternate titles and ids', () => {
    const l = filled();
    expect(ids(l, 'zed')).toEqual(['2']);
    expect(ids(l, '#3')).toEqual(['3']);
  });
  it('combines filters and sorts', () => {
    const l = filled();
    expect(ids(l, '', { score: 'none' })).toEqual(['2']);
    expect(ids(l, '', { score: '7' })).toEqual(['1']);
    expect(ids(l, '', { genre: 'Drama', year: '2001', ranked: 'yes' })).toEqual(['1']);
    expect(ids(l, '', { tier: 'pool' })).toEqual(['2']);
    expect(ids(l, '', {}, 'score')).toEqual(['1', '3', '2']);
  });
  it('keeps Plan to Watch out of the tier and ranked filters', () => {
    const l = filled();
    const withPlanned = { ...l, items: { ...l.items, 9: { id: '9', title: 'Later', status: 'plan_to_watch', planned: true } } };
    expect(ids(withPlanned, '', { tier: 'pool' })).toEqual(['2']);
    expect(ids(withPlanned, '', { ranked: 'no' })).toEqual(['2']);
    expect(ids(withPlanned, '', { status: 'plan_to_watch' })).toEqual(['9']);
  });
  it('finds only the shows that have not moved in two months', () => {
    const l = filled();
    const now = Date.now();
    const old = { ...l, activity: [], items: { ...l.items, 2: { ...l.items['2'], addedAt: now - 90 * 86400000 }, 4: { id: '4', title: 'Delta', status: 'watching', addedAt: now } } };
    expect(ids(old, '', { stale: 'yes' })).toEqual(['2']);
    expect(ids(old, '', { status: 'watching' })).toEqual(['2', '4']);
  });
  it('maps AniList details without inventing values', () => {
    expect(toDetails({ genres: [], title: {}, synonyms: [] })).toEqual({ genres: [], altTitles: [] });
  });
});

describe('templates', () => {
  it('replaces tiers by name, keeps locked ones, and appends', () => {
    let l = filled();
    const s = l.tiers[0];
    l = tierReducer(l, { type: 'toggleLock', id: s.id });
    const tiers = [{ name: 'b', color: '#000000' }, { name: 'New', color: '#111111' }];
    const replaced = tierReducer(l, { type: 'applyTemplate', tiers, mode: 'replace' });
    expect(replaced.tiers.map((t) => t.name)).toEqual(['S', 'b', 'New']);
    expect(replaced.tiers[0].items).toEqual(['1']);
    expect(replaced.pool).toEqual(['2', '3']); // score 6 sat in tier C, which the template lacks
    expect(tierReducer(l, { type: 'applyTemplate', tiers, mode: 'append' }).tiers).toHaveLength(8);
  });
  it('saves, syncs and stays deleted', () => {
    const ws = emptyWorkspace();
    const listId = Object.keys(ws.lists)[0];
    const saved = storeReducer(initState(ws), { type: 'saveTemplate', listId, name: 'Mine' });
    expect(() => validateWorkspace(saved.ws)).not.toThrow();
    const id = Object.keys(saved.ws.templates)[0];
    const gone = storeReducer(saved, { type: 'deleteTemplate', listId, id });
    expect(mergeWorkspaces(gone.ws, saved.ws).templates).toEqual({});
    expect(() => validateWorkspace({ ...ws, templates: { x: { id: 'x', name: 'n', tiers: [{ name: 'a', color: 'red' }] } } })).toThrow();
  });
});
