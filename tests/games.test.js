import { describe, expect, it } from 'vitest';
import { advanceStreak, agreement, choicesFor, compare, currentStreak, dailyPick, maskSynopsis, seeded, seedOrder, shuffle, tierRank } from '../src/lib/games.js';
import { replay } from '../src/lib/bracket.js';
import { wrapped } from '../src/lib/wrapped.js';
import { emptyWorkspace, sanitizeList } from '../shared/schema.js';
import { initState, storeReducer } from '../src/lib/store.js';

const day = (s) => new Date(`${s}T12:00:00`);

describe('game helpers', () => {
  it('shuffles the same way for the same seed', () => {
    const a = shuffle([1, 2, 3, 4, 5, 6], seeded('x'));
    expect(shuffle([1, 2, 3, 4, 5, 6], seeded('x'))).toEqual(a);
    expect([...a].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('scores a blind ranking by the pairs the tiers can tell apart', () => {
    const list = { tiers: [{ items: ['a'] }, { items: ['b', 'c'] }, { items: ['d'] }] };
    const rank = tierRank(list);
    expect(rank('e')).toBe(3);
    expect(agreement(['a', 'b', 'c', 'd'], rank)).toBe(100);
    expect(agreement(['d', 'c', 'b', 'a'], rank)).toBe(0);
    expect(agreement(['b', 'c'], rank)).toBeNull();
  });

  it('seeds a knockout so the strongest get the byes and meet the weakest', () => {
    expect(seedOrder([1, 2, 3, 4])).toEqual([1, 4, 2, 3]);
    expect(seedOrder([1, 2, 3, 4, 5, 6])).toEqual([1, 2, 3, 6, 4, 5]);
    // Seeds 1 and 2 cannot meet before the final.
    const ids = seedOrder(['1', '2', '3', '4', '5', '6', '7', '8']);
    const first = replay('knockout', ids, []).match;
    expect([first.a, first.b]).toEqual(['1', '8']);
  });

  it('keeps the daily pick all day and counts a streak of days in a row', () => {
    const pool = ['1', '2', '3', '4', '5'];
    expect(dailyPick(pool, day('2026-03-01'))).toBe(dailyPick([...pool].reverse(), day('2026-03-01')));
    expect(dailyPick(pool, day('2026-03-01'), 1)).not.toBe(dailyPick(pool, day('2026-03-01')));
    expect(dailyPick([], day('2026-03-01'))).toBeNull();
    let s = advanceStreak(null, day('2026-03-01'));
    s = advanceStreak(s, day('2026-03-01'));
    s = advanceStreak(s, day('2026-03-02'));
    expect(s).toEqual({ last: '2026-03-02', streak: 2, best: 2 });
    expect(currentStreak(s, day('2026-03-03'))).toBe(2);
    expect(currentStreak(s, day('2026-03-04'))).toBe(0);
    expect(advanceStreak(s, day('2026-03-05'))).toEqual({ last: '2026-03-05', streak: 1, best: 2 });
  });

  it('hides the name in a synopsis and keeps it short', () => {
    const text = 'Edward Elric and Alphonse search for the stone. Fullmetal Alchemist follows them.\n\nMore.\n(Source: X)';
    expect(maskSynopsis(text, ['Fullmetal Alchemist: Brotherhood', 'Elric'])).toBe('Edward ▇▇▇ and Alphonse search for the stone. ▇▇▇ ▇▇▇ follows them.');
    expect(maskSynopsis('word '.repeat(100), [], 30).length).toBeLessThanOrEqual(31);
  });

  it('compares with a margin and offers four different titles', () => {
    expect(compare(8, 8.3, 0.5)).toBe('same');
    expect(compare(8, 9, 0.5)).toBe('higher');
    expect(compare(8, 7, 0)).toBe('lower');
    const shows = ['A', 'B', 'C', 'D', 'E'].map((t, i) => ({ id: String(i), title: t }));
    const choices = choicesFor(shows[0], shows);
    expect(choices).toHaveLength(4);
    expect(choices).toContain('A');
    expect(new Set(choices).size).toBe(4);
  });
});

describe('episodes in Anime Wrapped', () => {
  it('records watched episodes from MyAnimeList and counts them with milestones and finales', () => {
    const ws = emptyWorkspace();
    const list = Object.values(ws.lists)[0];
    list.items['5'] = { id: '5', title: 'A', status: 'watching', score: 0, progress: 5, episodes: 12, studio: 'Bones' };
    list.items['6'] = { id: '6', title: 'B', status: 'watching', score: 0, progress: 10, episodes: 12, studio: 'Bones' };
    list.pool.push('5', '6');
    let s = storeReducer(initState(ws), { type: 'malEntry', id: '5', byList: { [list.id]: { progress: 6 } } });
    s = storeReducer(s, { type: 'malSync', items: [{ id: '6', title: 'B', status: 'completed', score: 9, progress: 12, episodes: 12 }], targets: {}, skip: [] });
    const after = s.ws.lists[list.id];
    expect(after.activity.filter((e) => e.k === 'e').map((e) => [e.id, e.n])).toEqual([['5', 1], ['6', 2]]);
    // Saving keeps the episode events.
    expect(sanitizeList(after).activity.filter((e) => e.k === 'e')).toHaveLength(2);
    const w = wrapped(after, 0, Date.now() + 1000);
    expect(w.episodes).toBe(3);
    expect(w.finished.map((i) => i.id)).toEqual(['6']);
    expect(w.milestones.map((m) => m.label).sort()).toEqual(['Finale', 'Halfway']);
    expect(w.studios[0]).toEqual({ key: 'Bones', count: 2 });
    expect(w.hasData).toBe(true);
  });
});
