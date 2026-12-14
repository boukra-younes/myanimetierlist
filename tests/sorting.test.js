import { describe, expect, it } from 'vitest';
import { NO_FILTERS, filterItems } from '../src/lib/filters.js';

const item = (id, title, score, year) => ({ id, title, score, year, status: 'completed' });
const list = {
  tiers: [],
  items: { 1: item('1', 'B', 5, 2001), 2: item('2', 'A', 0), 3: item('3', 'C', 9, 2010), 4: item('4', 'D', 0, 1999) },
};
const titles = (sort, reverse, filters = NO_FILTERS) => filterItems(list, '', filters, sort, reverse).map((i) => i.title).join('');

describe('library sorting', () => {
  it('keeps shows without a value last in both directions', () => {
    expect(titles('score', false)).toBe('CBAD');
    expect(titles('score', true)).toBe('BCDA');
    expect(titles('year', true)).toBe('DBCA');
  });
  it('sorts inside a filter', () => {
    expect(titles('year', false, { ...NO_FILTERS, score: 'none' })).toBe('DA');
    expect(titles('title', true, { ...NO_FILTERS, score: 'none' })).toBe('DA');
    expect(titles('score', true, { ...NO_FILTERS, score: '5' })).toBe('BC');
  });
});
