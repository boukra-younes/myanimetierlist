import { describe, expect, it } from 'vitest';
import { newList } from '../shared/schema.js';
import { achievements, continueWatching, gameRecords, goalProgress, level, nextUp, parseGoals, recentActivity, staleWatching, tasteFacts } from '../src/lib/profile.js';
import { community } from '../src/lib/watchStats.js';

const DAY = 86400000;
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();
const now = at(2026, 12, 15);
const show = (id, extra = {}) => ({ id: String(id), title: `T${id}`, status: 'completed', score: 0, genres: [], ...extra });

describe('levels', () => {
  it('gives a title and the distance to the next', () => {
    expect(level(0)).toMatchObject({ title: 'Newcomer', next: 'Explorer', remaining: 10, progress: 0 });
    expect(level(30)).toMatchObject({ title: 'Explorer', next: 'Regular', remaining: 20, progress: 0.5 });
    expect(level(499).remaining).toBe(1);
    expect(level(800)).toMatchObject({ title: 'Living legend', next: null, remaining: 0, progress: 1 });
  });
});

describe('taste', () => {
  const items = [
    ...Array.from({ length: 8 }, (_, i) => show(i, { genres: ['Action'], score: 7, year: 2012, studio: 'A', format: 'TV' })),
    ...Array.from({ length: 4 }, (_, i) => show(20 + i, { genres: ['Drama'], score: 9, year: 2004, studio: 'B', format: 'TV' })),
  ];
  it('names the favourites, and the best-scored genre when it differs', () => {
    const facts = tasteFacts(items);
    const by = Object.fromEntries(facts.map((f) => [f.key, f]));
    expect(by.genre).toMatchObject({ value: 'Action', detail: '8 shows', filter: { genre: 'Action' } });
    expect(by['best-genre']).toMatchObject({ value: 'Drama', filter: { genre: 'Drama' } });
    expect(by.studio.value).toBe('A');
    expect(by.decade).toMatchObject({ value: '2010s', filter: { decade: '2010' } });
    expect(by.format.value).toBe('Mostly series');
    expect(by.style).toMatchObject({ value: 'Generous', detail: 'average 7.7' });
  });
  it('says nothing it cannot back up', () => {
    expect(tasteFacts([show(1, { genres: ['Action'], score: 8 })]).map((f) => f.key)).toEqual(['genre']);
    expect(tasteFacts([])).toEqual([]);
  });
  it('compares with the crowd when it can', () => {
    const rated = Array.from({ length: 12 }, (_, i) => show(i, { genres: ['A'], score: 9, community: 70 }));
    expect(tasteFacts(rated, community(rated)).find((f) => f.key === 'style')).toMatchObject({ value: 'Generous', detail: '+2.0 against AniList' });
  });
  it('spots finishers and quick droppers', () => {
    const f = (done, dropped) => tasteFacts([...Array.from({ length: done }, (_, i) => show(i)), ...Array.from({ length: dropped }, (_, i) => show(100 + i, { status: 'dropped' }))]).find((x) => x.key === 'finish');
    expect(f(19, 1).value).toBe('Finisher');
    expect(f(5, 5).value).toBe('Quick to drop');
    expect(f(7, 3)).toBeUndefined();
  });
});

describe('watching now', () => {
  it('lists the furthest along first and keeps shows of unknown length last', () => {
    const rows = continueWatching([
      show(1, { status: 'watching', progress: 3, episodes: 12 }), show(2, { status: 'watching', progress: 11, episodes: 12 }),
      show(3, { status: 'watching', progress: 40 }), show(4), 
    ]);
    expect(rows.map((r) => r.item.id)).toEqual(['2', '1', '3']);
    expect(rows[0].share).toBeCloseTo(11 / 12);
    expect(rows[2].share).toBeNull();
    expect(continueWatching([show(1, { status: 'watching', progress: 9, episodes: 1 })])[0].progress).toBe(1); // never past the last episode
  });
  it('finds shows that have not moved in two months', () => {
    const list = { activity: [{ t: now - 100 * DAY, k: 'e', id: '1', n: 1 }, { t: now - 3 * DAY, k: 'e', id: '2', n: 1 }] };
    const items = [
      show(1, { status: 'watching' }), show(2, { status: 'watching', addedAt: now - 300 * DAY }), // 2 moved recently
      show(3, { status: 'watching', addedAt: now - 90 * DAY }), show(4, { status: 'watching', addedAt: now - 5 * DAY }),
      show(5, { status: 'watching' }), // no date at all: not claimed
    ];
    expect(staleWatching(items, list, now).map((i) => i.id)).toEqual(['1', '3']);
  });
});

describe('recent activity', () => {
  it('describes the latest events, newest first, and leaves imports out', () => {
    const list = newList('x');
    const tier = list.tiers[0];
    for (let i = 0; i < 20; i++) list.items[`b${i}`] = show(`b${i}`, { addedAt: at(2026, 3, 1) });
    list.items.a = show('a', { title: 'Alpha', addedAt: at(2026, 12, 10) });
    list.activity = [
      { t: at(2026, 12, 12), k: 'r', id: 'a', to: tier.id }, { t: at(2026, 12, 13), k: 'e', id: 'a', n: 3 }, { t: at(2026, 12, 14), k: 'u', id: 'a' },
      { t: at(2026, 12, 14), k: 'e', id: 'gone', n: 1 }, { t: now + DAY, k: 'e', id: 'a', n: 1 },
    ];
    const rows = recentActivity(list, now);
    expect(rows.map((r) => r.text)).toEqual(['Taken off the board', '3 episodes watched', `Ranked in ${tier.name}`, 'Added to your list']);
    expect(rows.every((r) => r.title === 'Alpha')).toBe(true);
    expect(recentActivity(list, now, 2)).toHaveLength(2);
  });
});

describe('goals', () => {
  it('keeps only this year\'s goals and sensible numbers', () => {
    expect(parseGoals('{"year":2026,"finish":24,"episodes":-3,"rank":"x"}', 2026)).toEqual({ year: 2026, finish: 24 });
    expect(parseGoals('{"year":2025,"finish":24}', 2026)).toBeNull();
    expect(parseGoals('{"year":2026}', 2026)).toBeNull();
    expect(parseGoals('nonsense', 2026)).toBeNull();
    expect(parseGoals(undefined, 2026)).toBeNull();
  });
  it('counts what was done this year and says how it is going', () => {
    const list = newList('x');
    list.items.a = show('a', { episodes: 12, progress: 12, marks: { 12: at(2026, 6, 1) } });
    list.items.b = show('b', { episodes: 12, progress: 12, marks: { 12: at(2025, 6, 1) } }); // last year
    list.activity = [{ t: at(2026, 5, 1), k: 'e', id: 'a', n: 40 }, { t: at(2026, 5, 2), k: 'r', id: 'a', to: 'x' }, { t: at(2025, 5, 1), k: 'e', id: 'b', n: 90 }];
    const rows = goalProgress(list, { year: 2026, finish: 2, episodes: 40, rank: 100 }, now);
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    expect(by.finish).toMatchObject({ value: 1, target: 2, share: 0.5, state: 'behind' }); // nearly the whole year has gone
    expect(by.episodes).toMatchObject({ value: 40, state: 'done', perWeek: 0 }); // last year's 90 do not count
    expect(by.rank).toMatchObject({ value: 1, target: 100, state: 'behind' });
    expect(by.rank.perWeek).toBeGreaterThan(40); // 99 left, about 2 weeks left
    expect(by.rank.projected).toBeGreaterThanOrEqual(1);
    expect(goalProgress(list, null, now)).toEqual([]);
    const early = goalProgress(list, { year: 2026, finish: 1 }, at(2026, 1, 2));
    expect(early[0].projected).toBeNull(); // too early in the year to project
  });
  it('calls a goal ahead or on pace by the share of the year gone', () => {
    const list = newList('x');
    list.activity = [{ t: at(2026, 6, 1), k: 'e', id: 'a', n: 60 }];
    list.items.a = show('a');
    const state = (target) => goalProgress(list, { year: 2026, episodes: target }, at(2026, 7, 1))[0].state;
    expect(state(100)).toBe('ahead'); // 60 of 100 at the half
    expect(state(120)).toBe('on pace');
    expect(state(200)).toBe('behind');
  });
});

describe('records and achievements', () => {
  it('reads what the games kept', () => {
    const kept = { daily: '{"last":"2026-12-14","streak":2,"best":9}', champions: '[{},{}]', 'blind-best': '85', 'hl-best': '12', 'guess-best-year': '40' };
    expect(gameRecords((k) => kept[k])).toEqual({ daily: 9, champions: 2, blind: 85, higherLower: 12, episodes: 0, guess: 40 });
    expect(gameRecords(() => undefined)).toEqual({ daily: 0, champions: 0, blind: 0, higherLower: 0, episodes: 0, guess: 0 });
    expect(gameRecords(() => 'garbage')).toMatchObject({ daily: 0, champions: 0 });
  });
  it('marks achievements earned from real numbers and lists the nearest next', () => {
    const items = Array.from({ length: 120 }, (_, i) => show(i, { score: (i % 10) + 1, episodes: 12, duration: 24, genres: [`G${i % 13}`], year: 1990 + (i % 40), studio: `S${i % 5}` }));
    const list = achievements({ items, ranked: 60, later: 3, records: gameRecords(() => undefined), active: { longest: 8 }, listed: 12 });
    const by = Object.fromEntries(list.map((a) => [a.name, a]));
    expect(by['Hundred club'].earned).toBe(true);
    expect(by.Collector).toMatchObject({ earned: false, have: 120, need: 250 });
    expect(by['Full scale'].earned).toBe(true);
    expect(by['All-rounder'].earned).toBe(true);
    expect(by['Time traveller'].earned).toBe(true);
    expect(by['Week streak'].earned).toBe(true);
    expect(by['Month streak']).toMatchObject({ have: 8, need: 30 });
    expect(by.Marathoner).toMatchObject({ have: 576, earned: true }); // 120 shows x 12 episodes x 24 minutes
    expect(by.Champion.earned).toBe(false);
    expect(by.Curator).toMatchObject({ earned: true, have: 12, need: 10 }); // shows put in the person's own lists
    expect(by['Quarter streak']).toMatchObject({ earned: false, have: 8, need: 90 });
    const next = nextUp(list, 3);
    expect(next).toHaveLength(3);
    expect(next.every((a) => !a.earned)).toBe(true);
    expect(next[0].have / next[0].need).toBeGreaterThanOrEqual(next[2].have / next[2].need);
  });
});
