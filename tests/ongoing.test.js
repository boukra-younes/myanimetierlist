import { describe, expect, it, beforeEach } from 'vitest';
import { isOngoing, noteAiring, resetOngoing } from '../src/lib/ongoing.js';

describe('ongoing badge', () => {
  beforeEach(() => resetOngoing());

  it('knows shows still airing from their cards', () => {
    noteAiring(new Map([['1', { id: '1', airing: 'RELEASING' }], ['2', { id: '2', airing: 'FINISHED' }], ['3', { id: '3' }]]));
    expect(isOngoing({ id: '1' })).toBe(true);
    expect(isOngoing({ id: 1 })).toBe(true);
    expect(isOngoing({ id: '2' })).toBe(false);
    expect(isOngoing({ id: '3' })).toBe(false);
  });

  it('forgets a show once it has finished', () => {
    noteAiring([{ id: '1', airing: 'RELEASING' }]);
    noteAiring([{ id: '1', airing: 'FINISHED' }]);
    expect(isOngoing({ id: '1' })).toBe(false);
  });

  it('believes a show that says how it airs', () => {
    noteAiring([{ id: '5', airing: 'RELEASING' }]);
    expect(isOngoing({ id: '5', airing: 'FINISHED' })).toBe(false);
    expect(isOngoing({ id: '9', airing: 'RELEASING' })).toBe(true);
    expect(isOngoing({ id: '9', airing: 'NOT_YET_RELEASED' })).toBe(false);
    expect(isOngoing(undefined)).toBe(false);
  });
});
