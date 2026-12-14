import { describe, expect, it } from 'vitest';
import { NO_FILTERS, filterItems } from '../src/lib/filters.js';
import { airingDays, genreTaste, tasteMatch, until } from '../src/lib/season.js';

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

describe('season helpers', () => {
  it('judges taste from scores and ignores unknown genres', () => {
    const taste = genreTaste([{ genres: ['Action'], score: 10 }, { genres: ['Horror'], status: 'dropped' }]);
    expect(tasteMatch(taste, ['Action'])).toBe(100);
    expect(tasteMatch(taste, ['Horror'])).toBe(0);
    expect(tasteMatch(taste, ['Sports'])).toBeNull();
  });
  it('groups upcoming episodes by local day and drops past ones', () => {
    const now = new Date(2026, 0, 5, 12);
    const show = (id, date) => ({ id, next: { at: date.getTime() } });
    const days = airingDays([show('later', new Date(2026, 0, 20)), show('today', new Date(2026, 0, 5, 20)), show('old', new Date(2026, 0, 1))], now);
    expect(days.map((d) => [d.label, d.shows.map((s) => s.id)])).toEqual([['Today', ['today']], ['Later', ['later']]]);
    expect(until(now.getTime() + 26 * 3600000, now.getTime())).toBe('in 1d 2h');
  });
});
