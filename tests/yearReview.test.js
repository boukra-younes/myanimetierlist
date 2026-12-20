import { describe, expect, it } from 'vitest';
import { reviewYears, yearReview } from '../src/lib/yearReview.js';

const list = {
  tiers: [{ id: 's', name: 'S', color: '#ff7f7f', items: ['2'] }, { id: 'a', name: 'A', color: '#ffbf7f', items: ['1', '3'] }],
  activity: [
    { t: Date.parse('2026-03-02T10:00:00'), k: 'e', id: '4', n: 5 },
    { t: Date.parse('2026-04-01T10:00:00'), k: 'r', id: '1', to: 'a' },
    { t: Date.parse('2026-05-01T10:00:00'), k: 'r', id: '1', to: 's' },
    { t: Date.parse('2026-06-01T10:00:00'), k: 'r', id: '1', to: 'a' },
  ],
};
const items = [
  { id: '1', title: 'One', status: 'completed', score: 7, finished: '2026-02-10', episodes: 12, duration: 24, genres: ['Action'], studio: 'Bones' },
  { id: '2', title: 'Two', status: 'completed', score: 9, finished: '2026-02-20', started: '2026-01-05', episodes: 24, duration: 24, genres: ['Action', 'Drama'], studio: 'Bones' },
  { id: '3', title: 'Three', status: 'completed', score: 8, finished: '2025-11-01', episodes: 12, duration: 24, genres: ['Comedy'] },
  { id: '4', title: 'Four', status: 'watching', score: 0, episodes: 12, duration: 20, genres: ['Drama'] },
];

describe('year in review', () => {
  it('counts what was finished and watched in the year', () => {
    const r = yearReview(items, list, 2026);
    expect(r.finished).toBe(2);
    expect(r.started).toBe(1);
    expect(r.episodes).toBe(12 + 24 + 5);
    expect(r.minutes).toBe(36 * 24 + 5 * 20);
    expect(r.mean).toBe(8);
    expect(r.genre).toEqual(['Action', 2]);
    expect(r.studio).toEqual(['Bones', 2]);
    expect(r.busiest.label).toBe('Feb');
    expect(r.best.map((b) => b.item.id)).toEqual(['2', '1']); // S tier first
    expect(r.first.id).toBe('1');
    expect(r.last.id).toBe('2');
    expect(r.moved).toEqual({ item: items[0], times: 3 });
  });

  it('keeps other years apart and lists the years', () => {
    expect(yearReview(items, list, 2025).finished).toBe(1);
    expect(reviewYears(items, list, Date.parse('2026-12-20'))).toEqual([2026, 2025]);
    expect(yearReview(items, list, 2024)).toMatchObject({ finished: 0, episodes: 0, mean: null, best: [], busiest: null });
  });
});
