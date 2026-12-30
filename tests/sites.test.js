import { describe, expect, it } from 'vitest';
import { siteNames } from '../src/lib/sites.js';

describe('the list sites named in messages', () => {
  it('names the ones the account is linked to, and none when logged out', () => {
    expect(siteNames({ mal: { id: 1 }, ani: null })).toBe('MyAnimeList');
    expect(siteNames({ mal: null, ani: { id: 2 } })).toBe('AniList');
    expect(siteNames({ mal: { id: 1 }, ani: { id: 2 } })).toBe('MyAnimeList and AniList');
    expect(siteNames(null)).toBe('');
  });
});
