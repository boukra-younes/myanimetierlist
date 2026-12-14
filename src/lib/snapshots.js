// Automatic local snapshots: a pure planner plus localStorage.
import { countItems } from '../../shared/schema.js';

export const KEEP = 5;
export const EVERY = 15 * 60 * 1000;

/** Should `prev` be kept before it is replaced by `next`? */
export function shouldSnapshot(snapshots, prev, next, now = Date.now()) {
  const before = countItems(prev);
  if (!before) return false;
  if (countItems(next) < before / 2) return true;
  return !snapshots.length || now - snapshots[0].at >= EVERY;
}

export function readSnapshots(key) {
  try { const v = JSON.parse(localStorage.getItem(`${key}:snapshots`)); return Array.isArray(v) ? v : []; } catch { return []; }
}

export function saveSnapshot(key, ws, now = Date.now()) {
  let list = [{ at: now, lists: Object.keys(ws.lists).length, items: countItems(ws), workspace: ws }, ...readSnapshots(key)].slice(0, KEEP);
  while (list.length) { // drop the oldest until it fits
    try { localStorage.setItem(`${key}:snapshots`, JSON.stringify(list)); return true; } catch { list = list.slice(0, -1); }
  }
  return false;
}

/** The snapshot to offer when the saved workspace is missing or unreadable. */
export const recoverable = (key) => readSnapshots(key).find((s) => s.items > 0) ?? null;
