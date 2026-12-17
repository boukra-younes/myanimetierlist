import { describe, expect, it } from 'vitest';
import {
  BULK_ADD, activity, breakdown, community, dropRates, enrich, genrePairs, heatmap, inScope, leftMinutes, overview, rankings,
  duration, queue, scoreStats, span, summaryText, tierStats, timeByStatus, watchedEpisodes, watchedMinutes, yearSeries,
} from '../src/lib/watchStats.js';

const show = (id, extra = {}) => ({ id: String(id), title: `T${id}`, status: 'completed', score: 0, genres: [], ...extra });
const card = (extra = {}) => ({ duration: 24, episodes: 12, anilistScore: 80, alPopularity: 1000, genres: ['Action'], year: 2010, studio: 'S', format: 'TV', ...extra });

describe('watch time', () => {
  it('fills what the list lacks from the cards and never overrides what the list has', () => {
    const [a, b] = enrich([show(1, { genres: ['Drama'], year: 1999 }), show(2)], new Map([['1', card()], ['2', card({ genres: ['Comedy'] })]]));
    expect([a.genres, a.year, a.duration, a.community, a.episodes]).toEqual([['Drama'], 1999, 24, 80, 12]);
    expect([b.genres, b.year, b.studio, b.format]).toEqual([['Comedy'], 2010, 'S', 'TV']);
    expect(enrich([show(3)], new Map())[0].duration).toBeNull();
    expect(enrich([show(3, { episodes: 26 })], new Map([['3', card()]]))[0].episodes).toBe(26);
  });
  it('counts all episodes of a completed show and the progress of the others', () => {
    expect(watchedEpisodes(show(1, { episodes: 24, progress: 0 }))).toBe(24); // finished, though no count was kept
    expect(watchedEpisodes(show(1, { progress: 7 }))).toBe(7); // finished, length unknown: what was counted
    expect(watchedEpisodes(show(1, { status: 'watching', progress: 30, episodes: 12 }))).toBe(12); // never more than there are
    expect(watchedEpisodes(show(1, { status: 'dropped', progress: 3 }))).toBe(3);
    expect(watchedEpisodes(show(1, { status: 'plan_to_watch', progress: 3 }))).toBe(0);
  });
  it('turns them into minutes only when the length is known', () => {
    expect(watchedMinutes(show(1, { episodes: 12, duration: 24 }))).toBe(288);
    expect(watchedMinutes(show(1, { episodes: 12 }))).toBeNull();
    expect(watchedMinutes(show(1, { status: 'plan_to_watch', episodes: 12, duration: 24 }))).toBe(0);
  });
  it('knows how much is left', () => {
    expect(leftMinutes(show(1, { status: 'watching', progress: 5, episodes: 12, duration: 24 }))).toBe(168);
    expect(leftMinutes(show(1, { status: 'plan_to_watch', progress: 0, episodes: 12, duration: 24 }))).toBe(288);
    expect(leftMinutes(show(1, { status: 'completed', episodes: 12, duration: 24 }))).toBe(0);
    expect(leftMinutes(show(1, { status: 'dropped', episodes: 12, duration: 24 }))).toBe(0);
    expect(leftMinutes(show(1, { status: 'watching', progress: 5, duration: 24 }))).toBeNull();
  });
  it('splits minutes into days and hours', () => {
    expect(span(1440 * 2 + 180 + 5)).toEqual({ days: 2, hours: 3, minutes: 5, total: 2 * 1440 + 185 });
  });
  it('adds an overview that says how much of the time is known, and the backlog', () => {
    const items = [
      show(1, { episodes: 12, duration: 24 }), show(2, { episodes: 24 }), // no length known for 2
      show(3, { status: 'watching', progress: 2, episodes: 10, duration: 20 }),
      show(4, { status: 'plan_to_watch', episodes: 6, duration: 30 }), show(5, { status: 'plan_to_watch' }),
      show(6, { status: 'dropped', progress: 1, episodes: 12, duration: 24 }),
    ];
    const o = overview(items, [show(9, { status: 'plan_to_watch', episodes: 2, duration: 25 })]);
    expect(o.episodes).toBe(12 + 24 + 2 + 0 + 0 + 1);
    expect(o.minutes).toBe(288 + 40 + 24); // show 2 is not guessed
    expect([o.timeKnown, o.timeOf]).toEqual([3, 4]);
    expect(o.backlog).toEqual({ minutes: 160 + 180 + 50, unknown: 1, shows: 4 });
    expect(o.finishRate).toBeCloseTo(2 / 3);
    expect([o.completed, o.dropped, o.watching, o.planned]).toEqual([2, 1, 1, 3]);
  });
});

describe('scores', () => {
  it('describes them without inventing anything for an empty set', () => {
    expect(scoreStats([show(1), show(2)])).toMatchObject({ count: 0, average: null, median: null });
    const s = scoreStats([8, 8, 9, 10, 6].map((n, i) => show(i, { score: n })));
    expect(s.count).toBe(5);
    expect(s.average).toBeCloseTo(8.2);
    expect(s.median).toBe(8);
    expect(s.modes).toEqual([8]);
    expect(s.deviation).toBeCloseTo(1.327, 2);
    expect(scoreStats([7, 9].map((n, i) => show(i, { score: n }))).median).toBe(8);
    expect(scoreStats([7, 9].map((n, i) => show(i, { score: n }))).modes).toEqual([9, 7]); // a tie lists both
  });
  it('compares with the crowd only with enough shows, and lists the biggest differences', () => {
    const few = Array.from({ length: 5 }, (_, i) => show(i, { score: 8, community: 70 }));
    expect(community(few).ready).toBe(false);
    const items = Array.from({ length: 10 }, (_, i) => show(i, { score: 5 + (i % 5), community: 70 }));
    items.push(show(20, { score: 10, community: 50 }), show(21, { score: 3, community: 85 }));
    const c = community(items);
    expect(c.ready).toBe(true);
    expect(c.lovedMore[0].item.id).toBe('20');
    expect(c.lovedLess[0].item.id).toBe('21');
    expect(c.lovedMore.every((p) => p.diff >= 2)).toBe(true);
    expect(typeof c.agreement).toBe('number');
    expect(c.average).toBeCloseTo(items.reduce((n, i) => n + i.score - i.community / 10, 0) / items.length);
  });
});

describe('breakdowns', () => {
  const items = [
    show(1, { genres: ['Action', 'Drama'], score: 9, studio: 'A', year: 2001, format: 'TV', episodes: 12, duration: 24 }),
    show(2, { genres: ['Action'], score: 7, studio: 'A', year: 2003, format: 'TV', episodes: 24, duration: 24 }),
    show(3, { genres: ['Action', 'Drama'], score: 8, studio: 'B', year: 2011, format: 'MOVIE', episodes: 1, duration: 100 }),
    show(4, { genres: ['Drama'], score: 6, status: 'dropped', year: 2012, format: 'TV' }),
    show(5, { genres: ['Action', 'Drama'], score: 0 }),
  ];
  it('counts, averages and adds time per value, by the measure asked', () => {
    expect(breakdown(items, 'genre', 'count').map((r) => [r.key, r.value])).toEqual([['Action', 4], ['Drama', 4]]);
    expect(breakdown(items, 'genre', 'score').map((r) => [r.key, +r.value.toFixed(2)])).toEqual([['Action', 8], ['Drama', 7.67]]);
    expect(breakdown(items, 'genre', 'time').map((r) => [r.key, r.value])).toEqual([['Action', 288 + 576 + 100], ['Drama', 288 + 100]]);
  });
  it('leaves out averages that rest on too few scores, and keeps decades in order', () => {
    expect(breakdown(items, 'studio', 'score')).toEqual([]); // 2 and 1 scored shows
    expect(breakdown(items, 'decade', 'count').map((r) => r.key)).toEqual([2000, 2010]);
  });
  it('finds the pairs of genres that come together', () => {
    expect(genrePairs(items)).toEqual([{ pair: ['Action', 'Drama'], count: 3 }]);
    expect(genrePairs(items, 4)).toEqual([]);
  });
  it('fills the years between the first and the last', () => {
    const rows = yearSeries(items);
    expect(rows[0]).toEqual({ year: 2001, count: 1, average: 9 });
    expect(rows.find((r) => r.year === 2002)).toEqual({ year: 2002, count: 0, average: null });
    expect(rows.at(-1).year).toBe(2012);
  });
  it('finds where shows are dropped most, with enough shows to say so', () => {
    const many = [...Array.from({ length: 6 }, (_, i) => show(i, { format: 'TV' })), ...Array.from({ length: 3 }, (_, i) => show(10 + i, { format: 'TV', status: 'dropped' })), show(20, { format: 'MOVIE', status: 'dropped' })];
    const rows = dropRates(many, 'format');
    expect(rows).toEqual([{ key: 'TV', started: 9, dropped: 3, rate: 1 / 3 }]);
  });
  it('is narrowed by scope', () => {
    expect(items.filter((i) => inScope(i, 'dropped')).map((i) => i.id)).toEqual(['4']);
    expect(items.filter((i) => inScope(i, 'watched'))).toHaveLength(5);
    expect(items.filter((i) => inScope(i, 'all'))).toHaveLength(5);
  });
});

describe('rankings', () => {
  it('lists the best, the worst, the longest and the hidden gems', () => {
    const items = Array.from({ length: 14 }, (_, i) => show(i + 1, { score: (i % 10) + 1, popularity: (i + 1) * 1000, episodes: 12, duration: 24, year: 2000 + i }));
    const r = rankings(items);
    expect(r.best[0].score).toBe(10);
    expect(r.best).toHaveLength(10);
    expect(r.worst[0].score).toBe(1);
    expect(r.gems.every((i) => i.score >= 8 && i.popularity <= 5000)).toBe(true);
    expect(r.oldest[0].year).toBe(2000);
    expect(r.newest[0].year).toBe(2013);
    expect(r.longest).toHaveLength(5);
    expect(rankings([show(1, { score: 9, popularity: 5 })]).gems).toEqual([]); // not enough shows to call anything a gem
  });
});

describe('activity', () => {
  const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();
  const now = at(2026, 12, 15);
  it('counts days, streaks, months and when in the week, and sets imports aside', () => {
    const items = {};
    for (let i = 0; i < BULK_ADD + 5; i++) items[`i${i}`] = { id: `i${i}`, addedAt: at(2026, 3, 1, 10) }; // an import
    items.x = { id: 'x', addedAt: at(2026, 12, 14) };
    items.y = { id: 'y' }; // no date
    const list = {
      items,
      activity: [
        { t: at(2026, 12, 13), k: 'r', id: 'x', to: 't' }, { t: at(2026, 12, 14, 21), k: 'e', id: 'x', n: 3 }, { t: at(2026, 12, 15, 8), k: 'e', id: 'x', n: 2 },
        { t: at(2026, 12, 1), k: 'r', id: 'x', to: 't' }, { t: at(2026, 12, 1), k: 'u', id: 'x' }, // an unrank is not counted
        { t: now + 99999999, k: 'r', id: 'x', to: 't' }, // from the future: ignored
      ],
    };
    const a = activity(list, now);
    expect(a.bulkShows).toBe(BULK_ADD + 5);
    expect(a.undated).toBe(1);
    expect(a.days.get('2026-03-01')).toBeUndefined();
    expect(a.days.get('2026-12-14')).toBe(2); // the add and the episodes
    expect(a.current).toBe(3); // 13th, 14th, 15th
    expect(a.longest).toBe(3);
    expect(a.busiest).toEqual({ day: '2026-12-14', count: 2 });
    expect(a.months.at(-1)).toEqual({ key: '2026-12', added: 1, episodes: 5 });
    expect(a.weekdays.reduce((n, v) => n + v, 0)).toBe(a.dated);
    expect(a.hours[21]).toBe(1);
  });
  it('keeps a streak alive until the day after', () => {
    const list = { items: {}, activity: [{ t: at(2026, 12, 13), k: 'r', id: 'x' }, { t: at(2026, 12, 14), k: 'r', id: 'x' }] };
    expect(activity(list, now).current).toBe(2); // nothing yet today, but yesterday counts
    expect(activity({ items: {}, activity: [{ t: at(2026, 12, 10), k: 'r', id: 'x' }] }, now).current).toBe(0);
  });
  it('lays the days out in weeks, Monday first, with levels', () => {
    const days = new Map([['2026-12-14', 1], ['2026-12-13', 4], ['2026-12-15', 9]]);
    const grid = heatmap(days, now, 4);
    expect(grid).toHaveLength(4);
    expect(grid.every((w) => w.length === 7)).toBe(true);
    const flat = grid.flat();
    expect(flat.find((d) => d.day === '2026-12-15')).toMatchObject({ count: 9, level: 4 });
    expect(flat.find((d) => d.day === '2026-12-14').level).toBeGreaterThan(0);
    expect(new Date(`${grid[0][0].day}T12:00:00`).getDay()).toBe(1); // Monday
    expect(flat.find((d) => d.day === '2026-12-16')?.future).toBe(true);
    expect(flat.filter((d) => d.future).length).toBeLessThan(7);
  });
});

describe('summary text', () => {
  it('is the numbers worth sharing, without the ones that are not known', () => {
    const o = overview([show(1, { episodes: 12, duration: 24 })]);
    const text = summaryText('Me', o, scoreStats([show(1, { score: 8 })]), 'Everything');
    expect(text).toContain('Me — 1 anime (Everything)');
    expect(text).toContain('Watch time: 4h across 12 episodes');
    expect(text).toContain('Average score 8.0');
    expect(text).not.toContain('Backlog');
  });
});

describe('tiers, queue and time per status', () => {
  it('counts per tier only what is in scope', () => {
    const list = { tiers: [{ id: 'a', name: 'S', color: '#f00', items: ['1', '2'] }, { id: 'b', name: 'A', color: '#0f0', items: ['3'] }] };
    const items = [show(1, { score: 9, episodes: 12, duration: 24 }), show(3, { score: 7, episodes: 1, duration: 100 })]; // 2 is out of scope
    expect(tierStats(list, items)).toEqual([
      { id: 'a', name: 'S', color: '#f00', count: 1, scored: 1, average: 9, minutes: 288 },
      { id: 'b', name: 'A', color: '#0f0', count: 1, scored: 1, average: 7, minutes: 100 },
    ]);
  });
  it('lists the queue by status with the quickest starts and the nearly finished', () => {
    const items = [
      show(1, { status: 'plan_to_watch', episodes: 12, duration: 24 }), show(2, { status: 'plan_to_watch', episodes: 1, duration: 90 }),
      show(3, { status: 'plan_to_watch' }), show(4, { status: 'watching', progress: 10, episodes: 12, duration: 24 }),
      show(5, { status: 'completed', episodes: 12, duration: 24 }),
    ];
    const q = queue(items);
    expect(q.byStatus).toEqual([
      { key: 'watching', count: 1, minutes: 48, unknown: 0 }, { key: 'on_hold', count: 0, minutes: 0, unknown: 0 },
      { key: 'plan_to_watch', count: 3, minutes: 288 + 90, unknown: 1 },
    ]);
    expect(q.quick.map((a) => a.item.id)).toEqual(['2', '1']);
    expect(q.long.map((a) => a.item.id)).toEqual(['1', '2']);
    expect(q.nearlyDone.map((a) => a.item.id)).toEqual(['4']);
  });
  it('splits time over the statuses and writes it for people', () => {
    const items = [show(1, { episodes: 12, duration: 24 }), show(2, { status: 'dropped', progress: 2, episodes: 12, duration: 24 })];
    expect(timeByStatus(items)).toEqual([{ key: 'completed', minutes: 288 }, { key: 'watching', minutes: 0 }, { key: 'on_hold', minutes: 0 }, { key: 'dropped', minutes: 48 }]);
    expect([duration(45), duration(552), duration(72 * 60), duration(4 * 1440 + 4 * 60 + 9)]).toEqual(['45m', '9h 12m', '3d 0h', '4d 4h']);
  });
});
