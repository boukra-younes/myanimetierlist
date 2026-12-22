import { describe, expect, it } from 'vitest';
import { newList } from '../shared/schema.js';
import { moveTo, putBefore } from '../src/lib/queue.js';
import { filterPlanned, genreTaste, lasting, lengthOf, paceOf, planned, sortPlanned, storyOf } from '../src/lib/upnext.js';

const list = (items) => { const l = newList('L'); for (const i of items) { l.items[i.id] = i; l.pool.push(i.id); } return l; };
const done = (id, score, genres) => ({ id, title: `Show ${id}`, status: 'completed', score, genres });

describe('taste', () => {
  it('likes the genres of the shows scored above the rest, and trusts a genre seen once less', () => {
    const taste = genreTaste(list([done('1', 10, ['Drama']), done('2', 9, ['Drama']), done('3', 9, ['Drama']), done('4', 4, ['Action']), done('5', 5, ['Action']), done('6', 10, ['Mystery'])]));
    expect(taste.get('Drama')).toBeGreaterThan(taste.get('Mystery'));
    expect(taste.get('Mystery')).toBeGreaterThan(0);
    expect(taste.get('Action')).toBeLessThan(0);
    expect(genreTaste(newList('empty')).size).toBe(0);
  });
});

describe('place in the story', () => {
  const pre = (...ids) => ({ e: ids.map((id) => ['PREQUEL', id, 'TV']) });
  const records = new Map([['2', pre('1')], ['3', pre('2')], ['4', { e: [['PREQUEL', '9', 'OVA'], ['SEQUEL', '5', 'TV']] }]]);
  it('knows what comes before', () => {
    expect(storyOf('1', records, {}, {})).toBeNull();
    expect(storyOf('4', records, {}, {})).toBeNull(); // only an OVA before it
    expect(storyOf('2', records, { 1: done('1', 9) }, {})).toEqual({ continues: done('1', 9) });
    expect(storyOf('2', records, { 1: { ...done('1', 0), status: 'watching' } }, {}).unfinished.id).toBe('1');
    expect(storyOf('3', records, {}, { 1: {}, 2: {}, 3: {} })).toEqual({ before: ['1', '2'] }); // the first one first
    expect(storyOf('3', records, {}, { 3: {} })).toEqual({ unseen: true });
    expect(storyOf('2', null, {}, {})).toBeNull(); // links not known yet
  });
  it('survives a loop in the links', () => {
    const loop = new Map([['1', pre('2')], ['2', pre('1')]]);
    expect(storyOf('1', loop, {}, { 1: {}, 2: {} })).toEqual({ before: ['2'] });
  });
});

const make = (id, card = {}, extra = {}) => planned({ id, title: `Plan ${id}`, at: Number(id) }, { card: { id, genres: [], ...card }, taste: new Map([['Drama', 0.2], ['Action', -0.2]]), story: null, watchlist: { 1: { title: 'Plan 1' } }, tierOf: () => [-1, 5], ...extra });

describe('planned shows', () => {
  it('gives the strongest reason, and a warning before any reason', () => {
    expect(make('2', { genres: ['Drama'], anilistScore: 90 }).why).toBe('You like Drama');
    expect(make('2', { genres: ['Action'], anilistScore: 90 }).why).toBe('Loved on AniList');
    expect(make('2', { episodes: 1, duration: 100 }).why).toBe('Done in 1h 40m');
    expect(make('2').why).toBe('');
    expect(make('2', {}, { story: { continues: done('8', 9) } }).why).toBe('Continues Show 8, which you gave 9');
    expect(make('2', { genres: ['Drama'] }, { story: { before: ['1'] } })).toMatchObject({ why: 'Comes after Plan 1', warn: true });
    expect(make('2', { airing: 'NOT_YET_RELEASED', genres: ['Drama'] })).toMatchObject({ why: 'Not out yet', warn: true });
    expect(planned({ id: '3', title: 'No card' }, { card: undefined, taste: new Map(), story: null, watchlist: {}, tierOf: () => [-1, 5] })).toMatchObject({ genres: [], binge: null, why: '' });
  });
  it('sorts: best fit, length (unknown last), score, title', () => {
    const a = make('1', { genres: ['Action'], anilistScore: 60, episodes: 12, duration: 24 });
    const b = make('2', { genres: ['Drama'], anilistScore: 85, episodes: 50, duration: 24 });
    const c = make('3', { genres: ['Drama'], anilistScore: 95 }, { story: { before: ['1'] } });
    const ids = (by) => sortPlanned([c, a, b], by).map((s) => s.id);
    expect(ids('best')[0]).toBe('2');
    expect(ids('short')).toEqual(['1', '2', '3']);
    expect(ids('long')).toEqual(['2', '1', '3']);
    expect(ids('score')).toEqual(['3', '2', '1']);
    expect(ids('newest')).toEqual(['3', '2', '1']);
    expect(ids('oldest')).toEqual(['1', '2', '3']);
  });
  it('filters by time, genre, kind and text', () => {
    const film = { ...make('1', { episodes: 1, duration: 110, genres: ['Drama'] }), format: 'MOVIE' };
    const series = make('2', { episodes: 24, duration: 24, genres: ['Action'], format: 'TV' });
    const unknown = make('3');
    const ids = (f) => filterPlanned([film, series, unknown], f).map((s) => s.id);
    expect(ids({})).toEqual(['1', '2', '3']);
    expect(ids({ time: 'evening' })).toEqual(['1']);
    expect(ids({ time: 'weekend' })).toEqual(['2']);
    expect(ids({ genre: 'Action' })).toEqual(['2']);
    expect(ids({ kind: 'movie' })).toEqual(['1']);
    expect(ids({ text: 'plan 2' })).toEqual(['2']);
  });
});

describe('time', () => {
  it('adds up what is known', () => {
    expect(lengthOf([{ episodes: 12, duration: 20 }, { episodes: 1, duration: 100 }, {}])).toEqual({ minutes: 340, episodes: 13, unknown: 1 });
  });
  it('reads a pace from the last eight weeks only when there is enough', () => {
    const now = 1e12, day = 86400000;
    const ep = (d, n) => ({ k: 'e', id: '1', t: now - d * day, n });
    expect(paceOf([ep(1, 3), ep(2, 3)], now)).toBeNull();
    expect(paceOf(Array.from({ length: 28 }, (_, d) => ep(d, 2)), now)).toBeCloseTo(2);
    expect(paceOf([...Array.from({ length: 28 }, (_, d) => ep(d, 2)), ep(3, 900), ep(90, 500)], now)).toBeLessThan(3); // catching up a list is not watching
    expect(paceOf(undefined, now)).toBeNull();
  });
  it('says how long that takes', () => {
    expect(lasting(2, 2)).toBe('1 day');
    expect(lasting(24, 2)).toBe('12 days');
    expect(lasting(60, 2)).toBe('4 weeks');
    expect(lasting(500, 2)).toBe('8 months');
    expect(lasting(0, 2)).toBe('');
  });
});

describe('order', () => {
  it('moves a show to a place and puts earlier parts before one', () => {
    expect(moveTo(['1', '2', '3'], '3', 0)).toEqual(['3', '1', '2']);
    expect(moveTo(['1', '2', '3'], '1', 2)).toEqual(['2', '3', '1']);
    expect(moveTo(['1'], '9', 0)).toEqual(['1']);
    expect(putBefore(['7', '3'], ['1', '2'], '3')).toEqual(['7', '1', '2', '3']);
    expect(putBefore(['1', '3', '2'], ['1', '2'], '3')).toEqual(['1', '2', '3']); // 1 keeps its place
    expect(putBefore(['1'], ['2'], '9')).toEqual(['1']);
    const full = Array.from({ length: 50 }, (_, i) => String(i + 100));
    expect(putBefore(full, ['1'], '100')).toBe(full);
  });
});
