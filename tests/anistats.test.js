import { describe, expect, it } from 'vitest';
import { KEYS, dated, daysToFinish, episodeCounts, headline, rankRows } from '../src/lib/aniStats.js';
import { baseRole, cleanCredits } from '../src/lib/credits.js';

const show = (id, extra) => ({ id: String(id), title: `S${id}`, status: 'completed', score: 0, episodes: 12, duration: 24, progress: 12, ...extra });

describe('AniList-style statistics', () => {
  it('ranks by count, time or mean score', () => {
    const items = [show(1, { genres: ['Action', 'Drama'], score: 9 }), show(2, { genres: ['Action'], score: 7 }), show(3, { genres: ['Drama'], score: 10, episodes: 24, progress: 24 })];
    const byCount = rankRows(items, KEYS.genre, 'count');
    expect(byCount.map((r) => [r.name, r.count, r.mean])).toEqual([['Action', 2, 8], ['Drama', 2, 9.5]]);
    expect(rankRows(items, KEYS.genre, 'time')[0].name).toBe('Drama');
    expect(rankRows(items, KEYS.genre, 'score')[0].name).toBe('Drama');
    expect(rankRows([show(4, { genres: ['Comedy'], score: 5 })], KEYS.genre, 'score')).toEqual([]); // one score is not enough
  });
  it('ranks people from credits, with their main role', () => {
    const c = cleanCredits({
      tags: [{ name: 'Time Skip', rank: 80 }, { name: 'Twist', rank: 90, isMediaSpoiler: true }, { name: 'Minor', rank: 10 }],
      studios: { edges: [{ isMain: true, node: { id: 1, name: 'Madhouse', isAnimationStudio: true } }, { isMain: false, node: { id: 2, name: 'VAP', isAnimationStudio: false } }] },
      staff: { edges: [{ role: 'Director', node: { id: 5, name: { full: 'A B' } } }, { role: 'Storyboard (eps 1-3)', node: { id: 5, name: { full: 'A B' } } }] },
      characters: { edges: [{ role: 'MAIN', node: { id: 9, name: { full: 'Hero' } }, voiceActors: [{ id: 77, name: { full: 'V A' }, image: { medium: 'https://img.test/v.jpg' } }] }] },
    });
    expect(c.tags).toEqual([['Time Skip', 80]]);
    expect(c.studios).toEqual([{ id: 1, name: 'Madhouse', main: true }]);
    expect(c.staff).toEqual([{ id: 5, name: 'A B', img: undefined, roles: ['Director', 'Storyboard'] }]);
    expect(baseRole('Episode Director (ep 4)')).toBe('Episode Director');
    const rows = rankRows([show(1, { score: 8 }), show(2, { score: 6 })], (i) => KEYS.voice(i, c));
    expect(rows[0]).toMatchObject({ key: 77, name: 'V A', note: 'Hero', count: 2, mean: 7 });
  });
  it('sums the headline and the episode lengths', () => {
    const h = headline([show(1, { score: 6 }), show(2, { score: 8 }), show(3, { status: 'plan_to_watch' })]);
    expect(h).toMatchObject({ total: 3, episodes: 24, mean: 7, deviation: 1 });
    expect(h.days).toBeCloseTo((24 * 24) / 1440);
    expect(h.daysPlanned).toBeCloseTo((12 * 24) / 1440);
    expect(episodeCounts([show(1, { episodes: 1 }), show(2, { episodes: 12 })]).filter((b) => b.count).map((b) => b.label)).toEqual(['1', '7-16']);
  });
  it('reads the watch dates', () => {
    expect(daysToFinish({ started: '2024-01-01', finished: '2024-01-10' })).toBe(10);
    expect(daysToFinish({ started: '2024-01', finished: '2024-01-10' })).toBeNull();
    const d = dated([show(1, { started: '2024-03-01', finished: '2024-03-05' }), show(2, { finished: '2023-12-20' }), show(3, { status: 'watching', started: '2024-04-02' })], new Date('2024-06-01'));
    expect(d).toMatchObject({ finished: 2, finishedThisYear: 1, withDates: 3, averageDays: 5 });
    expect(d.years).toEqual([{ key: '2023', label: '2023', value: 1 }, { key: '2024', label: '2024', value: 1 }]);
    expect(d.months.find((m) => m.key === '2024-03').value).toBe(1);
    expect(d.startedMonths.find((m) => m.key === '2024-04').value).toBe(1);
    expect(d.recent.map((i) => i.id)).toEqual(['1', '2']);
  });
});

describe('AniList recommendations', async () => {
  const { pickRecommendations } = await import('../src/components/AniRecs.jsx');
  it('prefers what several favourites lead to, and leaves out what is already there', () => {
    const s = (id) => ({ id: String(id), title: `S${id}` });
    const links = [{ seed: s(1), liked: [s(10), s(11), s(2)] }, { seed: s(2), liked: [s(11), s(12)] }];
    expect(pickRecommendations(links, new Set(['1', '2'])).map((r) => [r.show.id, r.from])).toEqual([['11', ['S1', 'S2']], ['10', ['S1']], ['12', ['S2']]]);
  });
});
