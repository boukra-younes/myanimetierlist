import { describe, expect, it } from 'vitest';
import { freshEpisodes, planAlerts } from '../src/lib/alerts.js';

const NOW = Date.UTC(2026, 11, 17, 12);
const H = 3600000;
const watching = (id, extra = {}) => ({ id: String(id), title: `Show ${id}`, status: 'watching', progress: 2, ...extra });

describe('episode alerts', () => {
  it('counts the episodes that came out and are not watched yet', () => {
    expect(freshEpisodes({ progress: 2 }, { next: { episode: 6, at: NOW } })).toBe(3);
    expect(freshEpisodes({ progress: 5 }, { next: { episode: 6, at: NOW } })).toBe(0);
    expect(freshEpisodes({ progress: 9 }, { next: { episode: 6, at: NOW } })).toBe(0);
    expect(freshEpisodes({ progress: 2 }, null)).toBe(0); // finished or unknown: nothing is "new"
  });

  it('plans the next episode and the weekly ones, only for shows being watched', () => {
    const airing = { 1: { episodes: 12, next: { episode: 5, at: NOW + 5 * H } }, 2: { episodes: 12, next: { episode: 3, at: NOW + H } } };
    const plan = planAlerts([watching(1), watching(2, { status: 'completed' }), watching(3)], airing, NOW);
    expect(plan.map((p) => p.body)).toEqual(['Episode 5 is out now', 'Episode 6 is out now']); // two weeks ahead holds two
    expect(plan[0]).toMatchObject({ id: 10, title: 'Show 1', at: NOW + 5 * H });
    expect(plan[1].id).toBe(11);
  });

  it('stops at the last episode, skips the past, and stays within the phone limit', () => {
    expect(planAlerts([watching(1)], { 1: { episodes: 5, next: { episode: 5, at: NOW + H } } }, NOW)).toHaveLength(1);
    expect(planAlerts([watching(1)], { 1: { episodes: 12, next: { episode: 5, at: NOW - H } } }, NOW).map((p) => p.body)).toEqual(['Episode 6 is out now', 'Episode 7 is out now']); // episode 5 is already out
    const many = Array.from({ length: 80 }, (_, i) => watching(i + 1));
    const airing = Object.fromEntries(many.map((s) => [s.id, { episodes: 12, next: { episode: 3, at: NOW + H } }]));
    expect(planAlerts(many, airing, NOW).length).toBe(60);
  });
});
