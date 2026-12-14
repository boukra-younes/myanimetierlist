import { describe, expect, it } from 'vitest';
import { newList } from '../shared/schema.js';
import { tierReducer } from '../src/lib/tierState.js';
import { distribute, nextPair, ranked, standings, targetFor } from '../src/lib/tournament.js';
import { wrapped } from '../src/lib/wrapped.js';

const ids = ['1', '2', '3', '4'];

describe('tournament', () => {
  it('applies Elo, counts ties as half and ignores skips', () => {
    const win = standings(ids, [{ a: '1', b: '2', r: 'a' }]);
    expect([win['1'].rating, win['2'].rating]).toEqual([1516, 1484]);
    expect(standings(ids, [{ a: '1', b: '2', r: 'tie' }])['1'].rating).toBe(1500);
    expect(standings(ids, [{ a: '1', b: '2', r: 'skip' }])['1'].compared).toBe(0);
  });
  it('never repeats a pair and ends when all are used', () => {
    const log = [];
    const seen = new Set();
    for (let pair = nextPair(ids, log); pair; pair = nextPair(ids, log)) {
      seen.add([...pair].sort().join());
      log.push({ a: pair[0], b: pair[1], r: 'a' });
    }
    expect([log.length, seen.size]).toEqual([6, 6]);
    expect(targetFor(4)).toBe(6);
    expect(ranked(ids, log)).toHaveLength(4);
  });
  it('spreads shows without losing any', () => {
    const many = Array.from({ length: 17 }, (_, i) => String(i));
    for (const shape of ['even', 'pyramid']) {
      const plan = distribute(many, ['a', 'b', 'c'], shape);
      expect(Object.values(plan).flat()).toEqual(many);
    }
    expect(distribute(many, ['a', 'b', 'c'], 'pyramid').a.length).toBeLessThan(6);
  });
  it('applies a ranking without touching locked tiers', () => {
    let l = tierReducer(newList(), { type: 'addItems', items: ids.map((id) => ({ id, title: id })) });
    const [s, a] = l.tiers;
    l = tierReducer(l, { type: 'move', ids: ['4'], to: s.id });
    l = tierReducer(l, { type: 'toggleLock', id: s.id });
    l = tierReducer(l, { type: 'applyRanking', placements: { [s.id]: ['1'], [a.id]: ['2', '4', '1'] } });
    expect([l.tiers[0].items, l.tiers[1].items]).toEqual([['4'], ['2', '1']]);
    expect(l.pool).toEqual(['3']);
  });
});

describe('wrapped', () => {
  it('uses only recorded history', () => {
    const t = new Date(2026, 4, 1).getTime();
    let l = tierReducer(newList(), { type: 'addItems', items: [{ id: '1', title: 'A', score: 9 }] }, t);
    l = { ...l, activity: [{ t, k: 'r', id: '1', to: l.tiers[0].id }] };
    const year = wrapped(l, new Date(2026, 0, 1).getTime(), new Date(2027, 0, 1).getTime());
    expect([year.added, year.ranked, year.moves, year.busiest.count]).toEqual([1, 1, 1, 2]);
    expect(year.tierUse).toEqual([{ key: 'S', count: 1 }]);
    expect(wrapped(l, 0, t - 1).hasData).toBe(false);
  });
});
