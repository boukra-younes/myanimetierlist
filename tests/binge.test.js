import { describe, expect, it } from 'vitest';
import { bingeOf, formatBinge, optionalContent } from '../src/lib/binge.js';

describe('binge time', () => {
  it('is episodes times the length of an episode, and nothing without both', () => {
    expect(bingeOf({ episodes: 24, duration: 23 })).toEqual({ minutes: 552, episodes: 24, perEpisode: 23, partial: false });
    expect(bingeOf({ episodes: 1, duration: 118 }).minutes).toBe(118); // a film
    expect(bingeOf({ episodes: 24 })).toBeNull();
    expect(bingeOf({ episodes: 24, duration: 0 })).toBeNull();
    expect(bingeOf({ duration: 24 })).toBeNull();
    expect(bingeOf({ episodes: null, duration: 24, aired: 0 })).toBeNull();
    expect(bingeOf()).toBeNull();
  });
  it('counts the episodes aired so far when a show has no known total, and says so', () => {
    expect(bingeOf({ episodes: null, duration: 24, aired: 7 })).toEqual({ minutes: 168, episodes: 7, perEpisode: 24, partial: true });
    expect(bingeOf({ episodes: 12, duration: 24, aired: 7 }).episodes).toBe(12); // the total wins when known
  });
  it('writes minutes, hours and days plainly', () => {
    expect(formatBinge(0)).toBe('');
    expect(formatBinge(45)).toBe('45m');
    expect(formatBinge(60)).toBe('1h');
    expect(formatBinge(552)).toBe('9h 12m');
    expect(formatBinge(5999)).toBe('99h 59m');
    expect(formatBinge(6000)).toBe('4d 4h');
    expect(formatBinge(4320)).toBe('72h');
    expect(formatBinge(1440 * 7)).toBe('7d');
    expect(formatBinge(1440 * 3 - 20 + 6000)).toBe('7d 4h');
    expect(formatBinge(1440 * 5 - 1)).toBe('5d');
  });
});

describe('optional content', () => {
  const show = (id, format, extra = {}) => ({ id, format, episodes: 1, duration: 25, airing: 'FINISHED', ...extra });
  const relations = [
    { type: 'SIDE_STORY', show: show('2', 'OVA') },
    { type: 'SPIN_OFF', show: show('3', 'TV', { episodes: 12, duration: 24 }) },
    { type: 'SEQUEL', show: show('4', 'MOVIE') }, // a film that continues the story is main story, not optional
    { type: 'SEQUEL', show: show('5', 'SPECIAL') },
    { type: 'ALTERNATIVE', show: show('6', 'OVA') }, // repeats the show
    { type: 'SUMMARY', show: show('7', 'SPECIAL') }, // recap
    { type: 'PARENT', show: show('8', 'TV') },
    { type: 'SIDE_STORY', show: show('9', 'MUSIC') },
    { type: 'SIDE_STORY', show: show('10', 'OVA', { airing: 'NOT_YET_RELEASED' }) },
    { type: 'SIDE_STORY', show: show('11', 'OVA', { duration: null }) },
    { type: 'SIDE_STORY', show: show('2', 'OVA') }, // listed twice
    { type: 'SIDE_STORY', show: show('12', 'OVA') }, // not in Plan to Watch
  ];
  const plan = new Set(['2', '3', '4', '5', '6', '7', '8', '9', '10', '11']);
  it('is only the side material that is in Plan to Watch, has aired and is not a repeat of the show', () => {
    const out = optionalContent(relations, (id) => plan.has(id));
    expect(out.items.map((i) => i.show.id)).toEqual(['2', '3', '5']);
    expect(out.minutes).toBe(25 + 12 * 24 + 25);
    expect(out.unknown.map((s) => s.id)).toEqual(['11']); // planned, but its length is not known
  });
  it('is empty when nothing is planned', () => {
    expect(optionalContent(relations, () => false)).toEqual({ items: [], unknown: [], minutes: 0 });
    expect(optionalContent(undefined, () => true).items).toEqual([]);
  });
});
