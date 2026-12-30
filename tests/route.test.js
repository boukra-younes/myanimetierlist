import { describe, expect, it } from 'vitest';
import { pageAt, upgradeAddress, viewAt } from '../src/lib/route.js';

const upgraded = (address) => {
  const url = new URL(address, 'https://x.test');
  let to = null;
  upgradeAddress(url, { state: null, replaceState: (_, __, next) => { to = next; } });
  return to;
};

describe('page addresses', () => {
  it('shows the page an address names, else the tier list', () => {
    expect(viewAt('/')).toBe('editor');
    expect(viewAt('/library')).toBe('library');
    expect(viewAt('/stats/genres')).toBe('stats');
    expect(viewAt('/editor')).toBe('editor');
    expect(viewAt('/constructor')).toBe('editor');
  });
  it('knows which show or series an address is about', () => {
    expect(pageAt('/anime/52991')).toEqual({ view: 'anime', id: '52991' });
    expect(pageAt('/series/1')).toEqual({ view: 'series', id: '1' });
    expect(pageAt('/anime')).toEqual({ view: 'editor', id: null });
    expect(pageAt('/anime/a%20b')).toEqual({ view: 'editor', id: null });
    expect(upgraded('/anime/1')).toBeNull();
    expect(upgraded('/anime')).toBe('/');
  });
  it('knows the tab or game of a page', () => {
    expect(pageAt('/stats/genres')).toEqual({ view: 'stats', id: 'genres' });
    expect(pageAt('/play/daily')).toEqual({ view: 'play', id: 'daily' });
    expect(pageAt('/share/link')).toEqual({ view: 'share', id: 'link' });
    expect(pageAt('/settings')).toEqual({ view: 'settings', id: null });
    expect(upgraded('/stats/genres')).toBeNull();
    expect(upgraded('/settings')).toBeNull();
  });
  it('leads old #addresses to their page, keeping the query', () => {
    expect(upgraded('/#library')).toBe('/library');
    expect(upgraded('/?linked=ani#stats')).toBe('/stats?linked=ani');
    expect(upgraded('/index.html')).toBe('/');
  });
  it('leaves other addresses alone', () => {
    expect(upgraded('/')).toBeNull();
    expect(upgraded('/?share=abcdefghij')).toBeNull();
    expect(upgraded('/play')).toBeNull();
    expect(upgraded('/#welcome')).toBeNull();
  });
});
