import { describe, expect, it } from 'vitest';
import { newList } from '../shared/schema.js';
import { NO_FILTERS, filterItems } from '../src/lib/filters.js';
import { collection, insights, ranking, uniqueItems } from '../src/lib/stats.js';
import { tierReducer } from '../src/lib/tierState.js';

const show = (id, score, year, genres = ['Drama']) => ({ id: String(id), title: `T${id}`, status: 'completed', score, year, genres });
const build = (items) => tierReducer(newList(), { type: 'addItems', items });

describe('statistics', () => {
  it('counts the collection and averages only scored shows', () => {
    const c = collection(Object.values(build([show(1, 8, 2001), show(2, 0, 2003), show(3, 6, 1998)]).items));
    expect([c.total, c.scored, c.average]).toEqual([3, 2, 7]);
    expect(c.decades).toEqual([{ key: 1990, count: 1 }, { key: 2000, count: 2 }]);
    expect(c.histogram[7].count).toBe(1);
  });
  it('reports ties as ties', () => {
    const r = ranking(tierReducer(build([show(1, 10), show(2, 9)]), { type: 'autoFill' }));
    expect(r.most).toEqual(['S']);
    expect(r.least).toHaveLength(5);
  });
  it('waits for enough data, then finds shows placed against their score', () => {
    expect(insights(tierReducer(build([show(1, 9)]), { type: 'autoFill' }))).toBeNull();
    let l = tierReducer(build([1, 2, 3, 4, 5, 6].map((i) => show(i, i === 1 ? 3 : 9, 2001))), { type: 'autoFill' });
    l = tierReducer(l, { type: 'move', ids: ['1'], to: l.tiers[0].id });
    l = tierReducer(l, { type: 'move', ids: ['2'], to: l.tiers[5].id });
    const found = insights(l);
    expect(found.higher.map((g) => g.item.id)).toEqual(['1']);
    expect(found.lower.map((g) => g.item.id)).toEqual(['2']);
  });
  it('counts each show once across lists', () => {
    expect(uniqueItems([build([show(1, 0)]), build([show(1, 7), show(2, 5)])])).toHaveLength(2);
  });
  it('supports the drill-down filters', () => {
    const l = build([show(1, 8, 2001), show(2, 9, 1995)]);
    const ids = (f) => filterItems(l, '', { ...NO_FILTERS, ...f }, 'title').map((i) => i.id);
    expect(ids({ score: '=8' })).toEqual(['1']);
    expect(ids({ decade: '1990' })).toEqual(['2']);
  });
});
