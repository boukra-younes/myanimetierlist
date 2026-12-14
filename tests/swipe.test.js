import { describe, expect, it } from 'vitest';
import { buildDeck, direction, followsOf, laterSeason } from '../src/lib/swipeDeck.js';

const show = (id, extra = {}) => ({ id, genres: ['Action'], year: 2020, format: 'TV', ...extra });
const base = { gone: new Set(), collection: new Set(), watched: new Set(), means: {} };
const ids = (shows, opts = {}) => buildDeck(shows, { ...base, ...opts }).map((s) => s.id);

describe('swipe deck', () => {
  it('holds back later seasons until the earlier one was watched', () => {
    const shows = [show('1'), show('2', { follows: ['1'] })];
    expect(ids(shows)).toEqual(['1']);
    expect(ids(shows, { later: true })).toEqual(['1', '2']);
    expect(laterSeason(shows[1], new Set(['1']))).toBe(false);
  });
  it('only counts earlier series and movies, not OVAs', () => {
    expect(followsOf([{ type: 'PREQUEL', format: 'OVA', id: 1 }, { type: 'PREQUEL', format: 'TV', id: 2 }, { type: 'SEQUEL', format: 'TV', id: 3 }])).toEqual(['2']);
    expect(followsOf([{ type: 'PREQUEL', format: 'SPECIAL', id: 4 }], 'MOVIE')).toEqual(['4']);
  });
  it('drops swiped, collected, other versions and low scores', () => {
    const shows = [show('1'), show('2'), show('3', { versionOf: ['9'] }), show('4'), show('5')];
    expect(ids(shows, { gone: new Set(['1']), collection: new Set(['2']), watched: new Set(['9']), min: 7, means: { 4: 6 } })).toEqual(['5']);
    expect(ids(shows, { collection: new Set(['2']), include: true })).toContain('2');
  });
  it('reads a drag as a choice only when it goes far enough', () => {
    expect([direction(120, 10), direction(-120, 10), direction(10, -140), direction(40, 40), direction(0, 200)]).toEqual(['add', 'skip', 'seen', null, null]);
  });
});
