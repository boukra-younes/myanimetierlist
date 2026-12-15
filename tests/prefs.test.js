import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIMITS, emptyWorkspace, isSyncedPref, mergeWorkspaces, migrateAny, sanitizePrefs, validateWorkspace } from '../shared/schema.js';
import { storeReducer } from '../src/lib/store.js';

const withPrefs = (prefs) => ({ ...emptyWorkspace(), prefs });

describe('preferences that follow the account', () => {
  it('knows which keys the account keeps', () => {
    for (const k of ['seq-skip', 'seq-seen', 'lib-view', 'skipped', 'goals', 'guess-best-cover', 'tournament:abc123']) expect(isSyncedPref(k)).toBe(true);
    for (const k of ['guest', 'username', 'titles', 'guess-best-', 'tournament:', 'x', '__proto__', 'tournament:a/b']) expect(isSyncedPref(k)).toBe(false);
  });
  it('keeps known keys with text values and drops the rest', () => {
    const out = sanitizePrefs({ 'seq-skip': { v: '["1"]', t: 5 }, guest: { v: '1', t: 5 }, 'lib-view': { v: 3, t: 5 }, 'lib-sort': { v: 'a', t: 'x' }, 'ep-view': 'grid' });
    expect(out).toEqual({ 'seq-skip': { v: '["1"]', t: 5 } });
  });
  it('is capped: a value too long is dropped, and the newest win when there are too many bytes', () => {
    expect(sanitizePrefs({ skipped: { v: 'x'.repeat(LIMITS.prefValue + 1), t: 1 } })).toEqual({});
    const big = 'x'.repeat(LIMITS.prefValue);
    const many = Object.fromEntries(['skipped', 'champions', 'searches', 'daily', 'swipe-deck', 'cup-format', 'play-game', 'lib-sort', 'lib-view', 'ep-view', 'discover-view', 'season-view'].map((k, i) => [k, { v: big, t: i }]));
    const out = sanitizePrefs(many);
    expect(Object.values(out).reduce((n, e) => n + e.v.length, 0)).toBeLessThanOrEqual(LIMITS.prefsBytes);
    expect(out['season-view']).toBeDefined(); // the newest stayed
    expect(out.skipped).toBeUndefined(); // the oldest went
  });
  it('survives migration, and old workspaces without preferences get an empty set', () => {
    expect(migrateAny(withPrefs({ 'seq-skip': { v: '[]', t: 1 } })).prefs).toEqual({ 'seq-skip': { v: '[]', t: 1 } });
    const old = emptyWorkspace();
    delete old.prefs;
    expect(migrateAny(old).prefs).toEqual({});
  });
  it('is accepted by the server check, and a bad one is refused', () => {
    expect(() => validateWorkspace(withPrefs({ 'seq-skip': { v: '[]', t: 1 } }))).not.toThrow();
    const old = emptyWorkspace();
    delete old.prefs;
    expect(() => validateWorkspace(old)).not.toThrow();
    expect(() => validateWorkspace(withPrefs({ guest: { v: '1', t: 1 } }))).toThrow(/preferences/);
    expect(() => validateWorkspace(withPrefs({ 'lib-view': { v: 7, t: 1 } }))).toThrow(/preferences/);
    expect(() => validateWorkspace(withPrefs({ 'lib-view': { v: 'x', t: 'now' } }))).toThrow(/preferences/);
  });
  it('merges per key, the newest setting winning on either side', () => {
    const a = withPrefs({ 'lib-view': { v: 'rows', t: 10 }, 'seq-skip': { v: '["1"]', t: 5 } });
    const b = withPrefs({ 'lib-view': { v: 'grid', t: 20 }, 'ep-view': { v: 'list', t: 1 } });
    const merged = mergeWorkspaces(a, b).prefs;
    expect(merged).toEqual({ 'lib-view': { v: 'grid', t: 20 }, 'seq-skip': { v: '["1"]', t: 5 }, 'ep-view': { v: 'list', t: 1 } });
    expect(mergeWorkspaces(b, a).prefs).toEqual(merged);
  });
  it('is set by the pref action, leaves undo alone, and ignores unknown keys and no-ops', () => {
    const ws = emptyWorkspace();
    const state = { ws, history: { keep: 'me' } };
    const next = storeReducer(state, { type: 'pref', key: 'seq-skip', value: '["9"]' }, 100);
    expect(next.ws.prefs['seq-skip']).toEqual({ v: '["9"]', t: 100 });
    expect(next.history).toBe(state.history);
    expect(storeReducer(next, { type: 'pref', key: 'seq-skip', value: '["9"]' }, 200)).toBe(next);
    expect(storeReducer(state, { type: 'pref', key: 'guest', value: '1' }, 100)).toBe(state);
    expect(storeReducer(state, { type: 'pref', key: 'seq-skip', value: 5 }, 100)).toBe(state);
  });
});

describe('the browser side', () => {
  let store;
  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k),
      key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; },
    });
  });
  afterEach(async () => { (await import('../src/lib/storage.js')).pref.follow(null); vi.unstubAllGlobals(); });

  it('tells the account about changes only while following, and only for the keys it keeps', async () => {
    const { pref } = await import('../src/lib/storage.js');
    const seen = [];
    pref.set('seq-skip', '["1"]');
    pref.follow((k, v) => seen.push([k, v]));
    pref.set('seq-skip', '["1","2"]');
    pref.set('guest', '1');
    pref.set('lib-series', '');
    pref.follow(null);
    pref.set('lib-view', 'rows');
    expect(seen).toEqual([['seq-skip', '["1","2"]'], ['lib-series', '']]);
    expect(store.get('atl:guest')).toBe('1'); // still kept here
  });
  it('takes the account values into this browser and says whether anything changed', async () => {
    const { pref } = await import('../src/lib/storage.js');
    store.set('atl:lib-view', 'grid');
    expect(pref.hydrate({ 'lib-view': { v: 'grid', t: 1 } })).toBe(false);
    expect(pref.hydrate({ 'lib-view': { v: 'rows', t: 2 }, guest: { v: '1', t: 2 } })).toBe(true);
    expect(store.get('atl:lib-view')).toBe('rows');
    expect(store.has('atl:guest')).toBe(false);
  });
  it('lists what this browser has that the account does not', async () => {
    const { pref } = await import('../src/lib/storage.js');
    store.set('atl:seq-skip', '["4"]');
    store.set('atl:lib-view', 'rows');
    store.set('atl:guest', '1');
    store.set('unrelated', 'x');
    expect(pref.unsynced({ 'lib-view': { v: 'rows', t: 1 } })).toEqual([['seq-skip', '["4"]']]);
  });
});
