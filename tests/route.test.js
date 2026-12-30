import { describe, expect, it } from 'vitest';
import { upgradeAddress, viewAt } from '../src/lib/route.js';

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
