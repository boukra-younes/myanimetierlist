import { describe, expect, it } from 'vitest';
import { emptyWorkspace, exportJSON, mergeWorkspaces, migrateAny, newList, parseImport, validateWorkspace } from '../shared/schema.js';
import { parseMalXml } from '../src/lib/mal.js';
import { shouldSnapshot } from '../src/lib/snapshots.js';
import { initState, storeReducer } from '../src/lib/store.js';
import { activityDiff, tierReducer } from '../src/lib/tierState.js';

const items = [{ id: '1', title: 'A', status: 'completed', score: 10 }, { id: '2', title: 'B', status: 'completed', score: 0 }, { id: '3', title: 'C', status: 'watching', score: 7 }];
const filled = () => tierReducer(newList('L', 1), { type: 'addItems', items }, 2);

describe('board', () => {
  it('moves, inserts before a card and respects locks', () => {
    let l = filled();
    const [s, a] = l.tiers;
    l = tierReducer(l, { type: 'move', ids: ['1'], to: s.id });
    l = tierReducer(l, { type: 'move', ids: ['2'], to: s.id, before: '1' });
    expect(l.tiers[0].items).toEqual(['2', '1']);
    l = tierReducer(l, { type: 'toggleLock', id: s.id });
    expect(tierReducer(l, { type: 'move', ids: ['1'], to: a.id })).toBe(l);
    expect(tierReducer(l, { type: 'move', ids: ['3'], to: s.id })).toBe(l);
    expect(tierReducer(l, { type: 'clear' }).tiers[0].items).toEqual(['2', '1']);
  });
  it('re-import keeps the ranking and appends new shows', () => {
    let l = filled();
    l = tierReducer(l, { type: 'move', ids: ['1'], to: l.tiers[0].id });
    l = tierReducer(l, { type: 'addItems', items: [...items, { id: '4', title: 'D' }] });
    expect(l.tiers[0].items).toEqual(['1']);
    expect(l.pool).toEqual(['2', '3', '4']);
  });
  it('auto-fills by score and leaves unscored shows', () => {
    const l = tierReducer(filled(), { type: 'autoFill' });
    expect(l.tiers[0].items).toEqual(['1']);
    expect(l.tiers[2].items).toEqual(['3']);
    expect(l.pool).toEqual(['2']);
  });
  it('deletes a tier into another tier', () => {
    let l = tierReducer(filled(), { type: 'autoFill' });
    const [s, a] = l.tiers;
    l = tierReducer(l, { type: 'deleteTier', id: s.id, to: a.id });
    expect(l.tiers[0].items).toEqual(['1']);
    expect(activityDiff(filled(), filled())).toEqual([]);
  });
});

describe('store', () => {
  it('undoes and redoes, recording activity and keeping fetched covers', () => {
    const ws = emptyWorkspace();
    const listId = Object.keys(ws.lists)[0];
    const run = (s, a) => storeReducer(s, { listId, ...a });
    let s = run(initState(ws), { type: 'board', action: { type: 'addItems', items } });
    s = run(s, { type: 'board', action: { type: 'autoFill' } });
    s = run(s, { type: 'meta', metaById: { 1: { img: 'https://s4.anilist.co/a.jpg' } } });
    s = run(s, { type: 'undo' });
    expect(s.ws.lists[listId].pool).toEqual(['1', '2', '3']);
    expect(s.ws.lists[listId].items['1'].img).toBeDefined();
    expect(s.ws.lists[listId].activity.map((e) => e.k)).toEqual(['r', 'r', 'u', 'u']);
    s = run(s, { type: 'redo' });
    expect(s.ws.lists[listId].pool).toEqual(['2']);
    expect(() => validateWorkspace(s.ws)).not.toThrow();
  });
});

describe('schema', () => {
  it('migrates a single list and repairs duplicates', () => {
    const ws = migrateAny({ items: { 1: { title: 'A' }, 2: { title: 'B' } }, tiers: [{ name: 'S', color: '#ffffff', items: ['1', '1'] }], pool: ['1'] });
    const list = Object.values(ws.lists)[0];
    expect(list.tiers[0].items).toEqual(['1']);
    expect(list.pool).toEqual(['2']);
    expect(() => validateWorkspace(ws)).not.toThrow();
  });
  it('merges: newest wins, deletions stick, empty defaults are dropped', () => {
    const a = emptyWorkspace();
    const l = { ...filled(), updatedAt: Date.now() };
    const b = { ...emptyWorkspace(), lists: { [l.id]: l } };
    expect(Object.keys(mergeWorkspaces(a, b).lists)).toEqual([l.id]);
    const gone = { ...a, deleted: { [l.id]: Date.now() + 1 } };
    expect(mergeWorkspaces(gone, b).lists[l.id]).toBeUndefined();
  });
  it('exports and re-imports as new lists, rejecting junk', () => {
    const l = filled();
    const [copy] = parseImport(exportJSON({ lists: { [l.id]: l } }, l.id));
    expect(copy.id).not.toBe(l.id);
    expect(copy.items).toEqual(l.items);
    expect(() => parseImport('nope')).toThrow();
    expect(() => parseImport('{"app":"other"}')).toThrow();
  });
  it('reads a MAL export', () => {
    const xml = `<myanimelist><myinfo><user_name>me</user_name></myinfo><anime><series_animedb_id>5</series_animedb_id>
      <series_title><![CDATA[X & Y]]></series_title><my_score>8</my_score><my_status>Plan to Watch</my_status></anime></myanimelist>`;
    expect(parseMalXml(xml).items[0]).toMatchObject({ id: '5', title: 'X & Y', score: 8, status: 'plan_to_watch' });
    expect(() => parseMalXml('<html>')).toThrow();
  });
  it('snapshots before a large removal', () => {
    const l = filled();
    const full = { lists: { [l.id]: l } };
    expect(shouldSnapshot([{ at: Date.now() }], full, { lists: {} })).toBe(true);
    expect(shouldSnapshot([{ at: Date.now() }], full, full)).toBe(false);
  });
});
