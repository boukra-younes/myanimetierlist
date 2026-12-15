import { describe, expect, it } from 'vitest';
import { newList, sanitizeList, validateWorkspace, combineLists } from '../shared/schema.js';
import { tierReducer } from '../src/lib/tierState.js';
import { initState, storeReducer } from '../src/lib/store.js';
import { buildSeries, collect, seriesScore, seriesBoard, byItem } from '../src/lib/series.js';

const show = (id, extra = {}) => ({ id, title: `Show ${id}`, status: 'completed', score: 0, ...extra });
function listWith(ids, placed = {}) {
  const list = newList('t', 1);
  list.items = Object.fromEntries(ids.map((id) => [id, show(id)]));
  list.pool = [...ids];
  for (const [tier, members] of Object.entries(placed)) {
    const t = list.tiers.find((x) => x.name === tier);
    t.items = members;
    list.pool = list.pool.filter((id) => !members.includes(id));
  }
  return list;
}
const run = (list, action, now = 100) => tierReducer(list, action, now);
const row = (list, name) => list.tiers.find((t) => t.name === name).items;

describe('shows that count as one item', () => {
  it('linking puts the other next to the one already ranked, in its tier', () => {
    const list = listWith(['1', '2', '3', '4'], { S: ['3', '1'], A: ['4'] });
    const next = run(list, { type: 'link', ids: ['1', '2'] });
    expect(row(next, 'S')).toEqual(['3', '1', '2']);
    expect(next.pool).toEqual([]);
    expect(next.same).toEqual([['1', '2']]);
    expect(next.items['2'].rankedAt).toBe(100);
  });
  it('when both are ranked in different tiers, the chosen one wins', () => {
    const list = listWith(['1', '2'], { S: ['1'], B: ['2'] });
    const next = run(list, { type: 'link', ids: ['1', '2'], keep: '2' });
    expect(row(next, 'B')).toEqual(['1', '2']);
    expect(row(next, 'S')).toEqual([]);
  });
  it('moving one moves both, in order, and never between a pair', () => {
    let list = run(listWith(['1', '2', '3', '4', '5'], { A: ['3', '4'] }), { type: 'link', ids: ['3', '4'] });
    list = run(list, { type: 'move', ids: ['2'], to: list.tiers.find((t) => t.name === 'A').id, before: '4' });
    expect(row(list, 'A')).toEqual(['2', '3', '4']);
    const s = list.tiers.find((t) => t.name === 'S').id;
    list = run(list, { type: 'move', ids: ['4'], to: s });
    expect(row(list, 'S')).toEqual(['3', '4']);
    expect(row(list, 'A')).toEqual(['2']);
    list = run(list, { type: 'move', ids: ['3'], to: 'pool' });
    expect(list.pool.filter((id) => ['3', '4'].includes(id))).toEqual(['3', '4']);
  });
  it('does not move at all while one of them is in a locked tier', () => {
    let list = run(listWith(['1', '2'], { S: ['1', '2'] }), { type: 'link', ids: ['1', '2'] });
    list = { ...list, tiers: list.tiers.map((t) => (t.name === 'S' ? { ...t, locked: true } : t)) };
    expect(run(list, { type: 'move', ids: ['1'], to: 'pool' })).toBe(list);
  });
  it('unlink separates a pair, and removing one show forgets the link', () => {
    const linked = run(listWith(['1', '2', '3']), { type: 'link', ids: ['1', '2'] });
    expect(run(linked, { type: 'unlink', id: '2' }).same).toBeUndefined();
    const gone = run(linked, { type: 'remove', ids: ['1'] });
    expect(gone.same).toBeUndefined();
    expect(Object.keys(gone.items)).toEqual(['2', '3']);
    // A show that already counts as one with another cannot be joined to a third.
    expect(run(linked, { type: 'link', ids: ['2', '3'] })).toBe(linked);
  });
  it('autoFill and merges keep a pair together', () => {
    let list = listWith(['1', '2', '3']);
    list.items['1'].score = 9;
    list = run(list, { type: 'link', ids: ['1', '2'] });
    list = run(list, { type: 'autoFill' });
    const placed = list.tiers.find((t) => t.items.includes('1'));
    expect(placed.items.slice(placed.items.indexOf('1'), placed.items.indexOf('1') + 2)).toEqual(['1', '2']);
  });
  it('the sanitiser drops links to shows that are gone, repeated ids and oversized groups', () => {
    const base = listWith(['1', '2', '3']);
    const clean = sanitizeList({ ...base, same: [['1', '2', '3'], ['2', '3'], ['3'], 'x', ['9', '1']] });
    expect(clean.same).toEqual([['1', '2']]);
    expect(sanitizeList({ ...base, same: [] }).same).toBeUndefined();
    expect(combineLists(base, [{ ...listWith(['1', '2', '3']), same: [['2', '3']] }]).same).toEqual([['2', '3']]);
  });
  it('the server accepts good links and refuses bad ones', () => {
    const ws = (same) => ({ version: 2, lists: { a: { ...listWith(['1', '2']), id: 'a', same } }, deleted: {}, templates: {}, watchlist: {}, dismissed: {} });
    expect(() => validateWorkspace(ws([['1', '2']]))).not.toThrow();
    expect(() => validateWorkspace(ws(undefined))).not.toThrow();
    expect(() => validateWorkspace(ws([['1', '9']]))).toThrow();
    expect(() => validateWorkspace(ws([['1', '2'], ['2', '1']]))).toThrow();
    expect(() => validateWorkspace(ws([['1']]))).toThrow();
  });
});

describe('same items in series', () => {
  const rec = (f, ...e) => ({ f, e });
  // A movie (9) with no links of its own, and a two-season show (1, 2).
  const records = new Map(Object.entries({
    1: rec('TV', ['SEQUEL', '2', 'TV']), 2: rec('TV', ['PREQUEL', '1', 'TV']), 9: rec('MOVIE'),
  }));
  it('joins the movie to the series and puts it next to its twin', () => {
    const apart = buildSeries(records, ['1', '2', '9']);
    expect(apart.groupOf.get('9')).not.toBe(apart.groupOf.get('1'));
    const same = [['2', '9']];
    const joined = buildSeries(records, ['1', '2', '9'], same);
    expect(joined.groupOf.get('9')).toBe(joined.groupOf.get('1'));
    expect(joined.canon.has('9')).toBe(true);
    const [members] = collect(['9', '1', '2'], joined, () => ({ year: 2000 }), same);
    expect(members.indexOf('9') - members.indexOf('2')).toBe(1);
  });
  it('counts twins once in the score', () => {
    const joined = buildSeries(records, ['1', '2', '9'], [['2', '9']]);
    const score = (id) => ({ 1: 10, 2: 6, 9: 8 })[id];
    expect(seriesScore(['1', '2', '9'], joined, score, [['2', '9']])).toBe(8.5); // 10 and the average of 6 and 8
    expect(seriesScore(['1', '2', '9'], joined, score)).toBe(8); // without the link, all three count
  });
  it('byItem keeps twins together even without series', () => {
    expect(byItem(['1', '2', '3', '9'], [['2', '9']])).toEqual([['1'], ['2', '9'], ['3']]);
  });
  it('the series board puts twins in one card, not counted twice when placing it', () => {
    const list = listWith(['1', '2', '9'], { S: ['1'], A: ['2', '9'] });
    list.same = [['2', '9']];
    const board = seriesBoard(list, buildSeries(records, ['1', '2', '9'], list.same));
    expect(board.tiers.flatMap((t) => t.items).length).toBe(1);
    expect(board.items[Object.keys(board.items)[0]].members.sort()).toEqual(['1', '2', '9']);
  });
});

describe('undo', () => {
  it('takes a link back together with the move it caused', () => {
    const list = listWith(['1', '2'], { S: ['1'], B: ['2'] });
    const ws = { version: 2, lists: { [list.id]: list }, deleted: {}, templates: {}, watchlist: {}, dismissed: {} };
    let state = initState(ws);
    state = storeReducer(state, { type: 'board', listId: list.id, action: { type: 'link', ids: ['1', '2'], keep: '2' } }, 500);
    expect(state.ws.lists[list.id].same).toEqual([['1', '2']]);
    state = storeReducer(state, { type: 'undo', listId: list.id }, 600);
    const back = state.ws.lists[list.id];
    expect(back.same).toBeUndefined();
    expect(back.tiers.find((t) => t.name === 'S').items).toEqual(['1']);
    expect(back.tiers.find((t) => t.name === 'B').items).toEqual(['2']);
    state = storeReducer(state, { type: 'redo', listId: list.id }, 700);
    expect(state.ws.lists[list.id].same).toEqual([['1', '2']]);
  });
});

describe('Plan to Watch goes back to the shelf', () => {
  const wsWith = (mutate) => {
    const list = listWith(['11', '12', '13'], { S: ['13'] });
    list.items['11'] = { ...list.items['11'], title: 'Saga', img: 'https://x/y.jpg', format: 'TV', year: 2010, status: 'watching' };
    list.items['13'].status = 'watching';
    mutate?.(list);
    return { version: 2, lists: { [list.id]: list }, deleted: { w_11: 5 }, templates: {}, watchlist: {}, dismissed: {}, listId: list.id };
  };
  it('an unranked show set back to Plan to Watch leaves the board and joins the shelf like one that was only saved', () => {
    const ws = wsWith();
    const id = ws.listId;
    const state = storeReducer(initState(ws), { type: 'malEntry', id: '11', byList: { [id]: { status: 'plan_to_watch' } } }, 900);
    const list = state.ws.lists[id];
    expect(list.items['11']).toBeUndefined();
    expect(list.pool).toEqual(['12']);
    expect(list.excluded ?? []).not.toContain('11');
    expect(state.ws.watchlist['11']).toMatchObject({ id: '11', title: 'Saga', img: 'https://x/y.jpg', format: 'TV', year: 2010, at: 900 });
    expect(state.ws.deleted.w_11).toBeUndefined();
  });
  it('a ranked show keeps its place, and links to a shelved show are forgotten', () => {
    const ws = wsWith((l) => { l.same = [['11', '12']]; });
    const id = ws.listId;
    let state = storeReducer(initState(ws), { type: 'malEntry', id: '13', byList: { [id]: { status: 'plan_to_watch' } } }, 900);
    expect(state.ws.lists[id].items['13'].status).toBe('plan_to_watch');
    expect(state.ws.watchlist['13']).toBeUndefined();
    state = storeReducer(state, { type: 'malEntry', id: '11', byList: { [id]: { status: 'plan_to_watch' } } }, 950);
    expect(state.ws.lists[id].same).toBeUndefined();
    expect(() => validateWorkspace(state.ws)).not.toThrow();
  });
  it('an old board that already has such a show is fixed by the next change', () => {
    const ws = wsWith((l) => { l.items['12'].status = 'plan_to_watch'; });
    const state = storeReducer(initState(ws), { type: 'settings', listId: ws.listId, patch: { titles: false } }, 900);
    expect(state.ws.watchlist['12']).toBeDefined();
    expect(state.ws.lists[ws.listId].items['12']).toBeUndefined();
  });
  it('nothing changes when no show is waiting', () => {
    const state = initState(wsWith());
    expect(storeReducer(state, { type: 'nothing' })).toBe(state);
  });
});
