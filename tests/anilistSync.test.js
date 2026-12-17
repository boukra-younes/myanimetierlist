import { describe, expect, it, vi } from 'vitest';
import { captureToken, mediaVariables, mirrorToAnilist, STATUS_MAP } from '../src/lib/anilistSync.js';

const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };

describe('anilist sync', () => {
  it('maps MAL statuses', () => expect(STATUS_MAP.on_hold).toBe('PAUSED'));
  it('builds the variables', () => {
    expect(mediaVariables(5, { status: 'watching', score: 8, progress: 3 })).toEqual({ mediaId: 5, status: 'CURRENT', scoreRaw: 80, progress: 3 });
    expect(mediaVariables(5, {})).toEqual({ mediaId: 5 });
  });
  it('captures and clears the token', () => {
    const s = store(); const replaceState = vi.fn();
    expect(captureToken({ hash: '#access_token=abc.def&token_type=Bearer', pathname: '/', search: '' }, { replaceState }, s)).toBe(true);
    expect(s.getItem('atl:anilist-token')).toBe('abc.def');
    expect(replaceState).toHaveBeenCalledWith(null, '', '/');
    expect(captureToken({ hash: '#welcome', pathname: '/', search: '' }, { replaceState }, s)).toBe(false);
  });
  it('looks up then saves, and reports expiry', async () => {
    const calls = [];
    const fetcher = async (u, o) => { const b = JSON.parse(o.body); calls.push(b.query.slice(0, 8)); return { ok: true, status: 200, json: async () => ({ data: b.query.startsWith('query') ? { Media: { id: 99 } } : { SaveMediaListEntry: { id: 1 } } }) }; };
    expect(await mirrorToAnilist(7001, { status: 'completed' }, { token: 't', fetcher })).toBe('ok');
    expect(calls).toEqual(['query($i', 'mutation']);
    expect(await mirrorToAnilist(7002, { status: 'completed' }, { token: '', fetcher })).toBe('skipped');
    const bad = async (u, o) => (JSON.parse(o.body).query.startsWith('query') ? { ok: true, status: 200, json: async () => ({ data: { Media: { id: 3 } } }) } : { ok: false, status: 401, json: async () => ({}) });
    await expect(mirrorToAnilist(7003, { status: 'dropped' }, { token: 't', fetcher: bad })).rejects.toMatchObject({ expired: true });
  });
});
