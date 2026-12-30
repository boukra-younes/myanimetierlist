import { describe, expect, it } from 'vitest';
import { buildSeries, cardOf, collect, moveSeries, seriesBoard, seriesScore } from '../src/lib/series.js';
import { newList, sanitizeList } from '../shared/schema.js';
import { tierReducer } from '../src/lib/tierState.js';

// 1 -> 2 -> 3 -> 4 (TV seasons, 3 is not on the list), 5 a sequel movie of 4,
// 6 and 7 side-story movies of 1, 8 a recap of 2, 20 an unrelated show, 30 unknown to AniList.
const rec = (f, ...e) => ({ f, e });
const records = new Map(Object.entries({
  1: rec('TV', ['SEQUEL', '2', 'TV'], ['SIDE_STORY', '6', 'MOVIE'], ['SIDE_STORY', '7', 'MOVIE']),
  2: rec('TV', ['PREQUEL', '1', 'TV'], ['SEQUEL', '3', 'TV'], ['SUMMARY', '8', 'SPECIAL']),
  3: rec('TV', ['PREQUEL', '2', 'TV'], ['SEQUEL', '4', 'TV']),
  4: rec('TV', ['PREQUEL', '3', 'TV'], ['SEQUEL', '5', 'MOVIE']),
  5: rec('MOVIE', ['PREQUEL', '4', 'TV']),
  6: rec('MOVIE', ['PARENT', '1', 'TV']),
  7: rec('MOVIE', ['PARENT', '1', 'TV']),
  8: rec('SPECIAL', ['PARENT', '2', 'TV']),
  20: rec('TV', ['CHARACTER', '1', 'TV']),
}));
const ids = ['1', '2', '4', '5', '6', '7', '8', '20', '30'];

describe('series', () => {
  const series = buildSeries(records, ids);

  it('puts seasons, movies and recaps of one anime together, across a gap', () => {
    const g = series.groupOf;
    for (const id of ['2', '4', '5', '6', '7', '8']) expect(g.get(id)).toBe(g.get('1'));
    expect(g.get('20')).not.toBe(g.get('1'));
    expect(g.get('30')).toBe('30');
  });

  it('counts the sequel chain, story movies included, as the main story and the rest as extras', () => {
    expect(['1', '2', '4', '5', '20', '30'].every((id) => series.canon.has(id))).toBe(true);
    expect(['6', '7', '8'].some((id) => series.canon.has(id))).toBe(false);
  });

  it('scores a series by its main story only', () => {
    const scores = { 1: 8, 2: 9, 4: 7, 5: 0, 6: 3, 7: 2, 8: 1 };
    expect(seriesScore(['1', '2', '4', '5', '6', '7', '8'], series, (id) => scores[id])).toBe(8);
    // Only extras on the list: their own average.
    const movies = buildSeries(records, ['6', '7']);
    expect(seriesScore(['6', '7'], movies, (id) => scores[id])).toBe(2.5);
  });

  it('orders a series main story first, by year', () => {
    const year = { 1: 2000, 2: 2001, 4: 2003, 5: 2004, 6: 1999, 7: 2002, 8: 2001 };
    const [group] = collect(['6', '4', '1', '8', '2'], series, (id) => ({ year: year[id] }));
    expect(group).toEqual(['1', '2', '4', '6', '8']);
  });
});

describe('series board', () => {
  function make() {
    const list = newList('t');
    for (const id of ['1', '2', '4', '6', '20']) list.items[id] = { id, title: `S${id}`, status: 'completed', score: Number(id) % 10, year: 2000 + Number(id) };
    list.tiers[0].items = ['1'];
    list.tiers[2].items = ['2', '6']; // a filler movie sits low; the main story averages to tier index 1
    list.tiers[2].items.push('4');
    list.pool = ['20'];
    return list;
  }
  const series = buildSeries(records, ['1', '2', '4', '6', '20']);

  it('shows one card per series, placed by where its main story sits', () => {
    const board = seriesBoard(make(), series);
    expect(board.tiers[1].items).toEqual(['1']); // mean of tiers 0, 2, 2 rounds to 1
    expect(board.pool).toEqual(['20']);
    expect(board.items['1'].parts).toBe(4);
    expect(board.items['1'].score).toBe(2.3); // 1, 2, 4: the movie (6) is left out
  });

  it('keeps its own placements, and the season board is untouched', () => {
    const list = make();
    const board = seriesBoard(list, series);
    const layout = moveSeries(board, ['1'], list.tiers[0].id, null);
    const next = tierReducer(list, { type: 'seriesLayout', layout });
    expect(next.tiers).toBe(list.tiers);
    expect(seriesBoard(next, series).tiers[0].items).toEqual(['1']);
    // Moved to Unranked, it stays there.
    const back = tierReducer(next, { type: 'seriesLayout', layout: moveSeries(seriesBoard(next, series), ['1'], 'pool', null) });
    expect(seriesBoard(back, series).pool).toContain('1');
    // A placement saved under any part still finds its series.
    const byMember = { ...list, seriesTiers: { [list.tiers[4].id]: ['6'] } };
    expect(seriesBoard(byMember, series).tiers[4].items).toEqual(['1']);
  });

  it('finds the card a part is shown by', () => {
    const board = seriesBoard(make(), series);
    expect(cardOf(board, '6')).toBe('1');
    expect(cardOf(board, '20')).toBe('20');
    expect(cardOf(board, 'nope')).toBe('nope');
  });

  it('does not move into or out of a locked tier', () => {
    const list = make();
    list.tiers[0].locked = true;
    const board = seriesBoard(list, series);
    expect(moveSeries(board, ['1'], list.tiers[0].id, null)).toBeNull();
  });

  it('survives saving and loading', () => {
    const list = { ...make(), seriesTiers: { pool: ['1', 'gone'], nope: ['2'] }, settings: { series: true } };
    const clean = sanitizeList(list);
    expect(clean.seriesTiers).toEqual({ pool: ['1'] });
    expect(clean.settings.series).toBe(true);
  });
});

describe('stories joined through an alternative version', () => {
  // Steins;Gate (1) continues into Steins;Gate 0 (3) only through an OVA (2) that is its alternative version.
  const gate = new Map(Object.entries({
    1: rec('TV', ['SEQUEL', '5', 'OVA'], ['ALTERNATIVE', '2', 'OVA']),
    2: rec('OVA', ['ALTERNATIVE', '1', 'TV'], ['SEQUEL', '3', 'TV']),
    3: rec('TV', ['PREQUEL', '2', 'OVA']),
    5: rec('OVA', ['PREQUEL', '1', 'TV']),
  }));
  it('puts the sequel in the same series and its main story', () => {
    const s = buildSeries(gate, ['1', '3']);
    expect(s.groupOf.get('1')).toBe(s.groupOf.get('3'));
    expect(s.canon.has('3')).toBe(true);
  });
  it('keeps an alternative version apart when it has no story of its own', () => {
    const lone = new Map(Object.entries({
      1: rec('TV', ['SEQUEL', '5', 'OVA'], ['ALTERNATIVE', '9', 'MOVIE']),
      5: rec('OVA', ['PREQUEL', '1', 'TV']),
      9: rec('MOVIE', ['ALTERNATIVE', '1', 'TV']),
    }));
    const s = buildSeries(lone, ['1', '9']);
    expect(s.groupOf.get('1')).not.toBe(s.groupOf.get('9'));
  });
});

describe('unseenSequels', () => {
  const rec = (e) => ({ f: 'TV', e });
  const records = new Map([
    ['1', rec([['SEQUEL', '2', 'TV'], ['SEQUEL', '7', 'OVA'], ['SIDE_STORY', '8', 'TV']])],
    ['2', rec([['PREQUEL', '1', 'TV'], ['SEQUEL', '3', 'MOVIE']])],
    ['4', rec([['SEQUEL', '5', 'TV']])],
    ['6', rec([['SEQUEL', '9', 'TV']])],
  ]);
  const list = { items: { 1: { status: 'completed' }, 2: { status: 'watching' }, 4: { status: 'dropped' }, 6: { status: 'completed' } }, excluded: [] };
  it('names the main-story sequels of finished and watched shows that are nowhere on the list', async () => {
    const { unseenSequels } = await import('../src/lib/series.js');
    // 2 is on the list; 7 is an OVA and 8 a side story; 4 was dropped, so its sequel is not news.
    expect(unseenSequels({ ...list, items: { ...list.items } }, records)).toEqual([{ from: '2', to: '3' }, { from: '6', to: '9' }]);
  });
  it('leaves out saved, dismissed and removed ones', async () => {
    const { unseenSequels } = await import('../src/lib/series.js');
    expect(unseenSequels({ ...list, excluded: ['3'] }, records, new Set(['9']))).toEqual([]);
  });
});
