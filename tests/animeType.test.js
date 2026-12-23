import { describe, expect, it } from 'vitest';
import { isSyncedPref, newList } from '../shared/schema.js';
import { MIN_SHOWS, TYPES, animeType, favourites } from '../src/lib/animeType.js';

const show = (id, extra = {}) => ({ id: String(id), title: `T${id}`, status: 'completed', score: 8, year: 2018, episodes: 12, popularity: 300000, genres: ['Action', 'Comedy', 'Drama', 'Fantasy'], ...extra });
const many = (n, extra) => Array.from({ length: n }, (_, i) => show(i, extra));

describe('anime type', () => {
  it('waits for enough watched shows', () => {
    expect(animeType([])).toEqual({ need: MIN_SHOWS });
    expect(animeType([...many(7), ...many(5, { status: 'plan_to_watch' }), ...many(5, { genres: [] })])).toEqual({ need: 3 });
  });
  it('goes by what is unusual for the list, not by what is most common everywhere', () => {
    // Action is on every show, but mysteries stand out far more.
    const t = animeType(many(30, { genres: ['Action', 'Mystery', 'Psychological', 'Thriller'] }));
    expect(t.key).toBe('mind');
    expect(t.name).toContain('Mind Reader');
    expect(t.facts[0]).toBe('Thriller is on 100% of your shows; about 8% is usual');
    for (const [key, { genres }] of Object.entries(TYPES)) expect(animeType(many(40, { genres })).key).toBe(key);
  });
  it('puts the strongest habit in the name, with the number behind it', () => {
    const old = animeType(many(20, { genres: ['Romance', 'Drama'], year: 1999 }));
    expect(old.name).toBe('The Nostalgic Romantic');
    expect(old.facts).toContain('100% of your shows are from before 2010');
    expect(animeType(many(20, { genres: ['Romance', 'Drama'], episodes: 50 })).name).toBe('The Tireless Romantic');
    expect(animeType(many(20, { genres: ['Romance', 'Drama'], popularity: 900 })).name).toBe('The Offbeat Romantic');
    expect(animeType(many(20, { genres: ['Romance', 'Drama'], score: 5 })).name).toBe('The Critical Romantic');
  });
  it('keeps every trait between 0 and 100, and leaves out what is not known', () => {
    const t = animeType(many(12, { year: undefined, episodes: undefined, popularity: null, score: 0 }));
    const by = Object.fromEntries(t.traits.map((x) => [x.key, x.value]));
    expect(by).toMatchObject({ old: null, long: null, critic: null, rare: null });
    for (const x of animeType([...many(12), ...many(12, { status: 'dropped' })]).traits) if (x.value !== null) { expect(x.value).toBeGreaterThanOrEqual(0); expect(x.value).toBeLessThanOrEqual(100); }
    expect(t.shows).toEqual([]);
  });
  it('shows the best-scored shows of the type', () => {
    const items = [...many(12, { genres: ['Romance'], score: 7 }), show('x', { genres: ['Romance', 'Drama'], score: 10 }), show('y', { genres: ['Action'], score: 10 })];
    const t = animeType(items);
    expect(t.shows[0].id).toBe('x');
    expect(t.shows.map((s) => s.id)).not.toContain('y');
  });
});

describe('favourites', () => {
  const list = newList('L');
  for (let i = 1; i <= 9; i++) list.items[i] = show(i, { score: i });
  list.tiers[0].items = ['2', '3'];
  it('are the best ones until some are picked', () => {
    expect(favourites(list, null)).toMatchObject({ picked: false });
    expect(favourites(list, 'nonsense').shows.map((s) => s.id)).toEqual(['3', '2', '9', '8']);
  });
  it('are the picked ones in order, without shows that are gone', () => {
    const f = favourites(list, JSON.stringify(['5', 'gone', '1', '5']));
    expect(f).toMatchObject({ picked: true });
    expect(f.shows.map((s) => s.id)).toEqual(['5', '1']);
    expect(favourites(list, '["gone"]').picked).toBe(false);
  });
  it('follow the account', () => expect(isSyncedPref('favourites')).toBe(true));
});
