import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyWorkspace, newList } from '../shared/schema.js';
import { EVERY, readSnapshots, saveSnapshot, shouldSnapshot, snapshotDue } from '../src/lib/snapshots.js';

const withItems = (n) => {
  const list = newList('x');
  for (let i = 0; i < n; i++) list.items[`i${i}`] = { id: `i${i}`, title: `T${i}`, status: 'completed', score: 0 };
  return { ...emptyWorkspace(), lists: { [list.id]: list } };
};

describe('automatic snapshots', () => {
  let store;
  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('localStorage', { getItem: vi.fn((k) => store.get(k) ?? null), setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('decides like the pure planner, from the stored date of the newest snapshot', () => {
    const prev = withItems(10), next = withItems(10);
    const now = Date.now();
    expect(snapshotDue('k1', prev, next, now)).toBe(true); // none kept yet
    saveSnapshot('k1', prev, now);
    expect(snapshotDue('k1', prev, next, now + 1000)).toBe(false);
    expect(snapshotDue('k1', prev, next, now + EVERY + 1)).toBe(true);
    expect(snapshotDue('k1', prev, withItems(4), now + 1000)).toBe(true); // lost more than half
    expect(snapshotDue('k1', withItems(0), next, now + EVERY * 3)).toBe(false); // nothing to keep
    expect(shouldSnapshot(readSnapshots('k1'), prev, next, now + 1000)).toBe(false);
  });
  it('reads the stored snapshots once per key, not on every change', () => {
    const prev = withItems(10);
    saveSnapshot('k2', prev, Date.now());
    const reads = () => localStorage.getItem.mock.calls.filter(([k]) => k === 'k2:snapshots').length;
    const before = reads();
    for (let i = 0; i < 50; i++) snapshotDue('k2', prev, prev);
    expect(reads() - before).toBeLessThanOrEqual(1); // one look at most, then it is kept in memory
  });
});
