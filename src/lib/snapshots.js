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

// Reading the snapshots means parsing up to five whole workspaces. Deciding whether one is due only needs the date of
// the newest, so that is kept in memory after the first look instead of being re-read on every change.
const newest = new Map();

/** Like shouldSnapshot, without reading the stored snapshots again after the first call for this key. */
export function snapshotDue(key, prev, next, now = Date.now()) {
  if (!countItems(prev)) return false;
  if (!newest.has(key)) { const [latest] = readSnapshots(key); newest.set(key, latest?.at ?? 0); }
  const at = newest.get(key);
  return shouldSnapshot(at ? [{ at }] : [], prev, next, now);
}

export function readSnapshots(key) {
  try { const v = JSON.parse(localStorage.getItem(`${key}:snapshots`)); return Array.isArray(v) ? v : []; } catch { return []; }
}

export function saveSnapshot(key, ws, now = Date.now()) {
  let list = [{ at: now, lists: Object.keys(ws.lists).length, items: countItems(ws), workspace: ws }, ...readSnapshots(key)].slice(0, KEEP);
  while (list.length) { // drop the oldest until it fits
    try { localStorage.setItem(`${key}:snapshots`, JSON.stringify(list)); newest.set(key, list[0].at); return true; } catch { list = list.slice(0, -1); }
  }
  return false;
}

/** The snapshot to offer when the saved workspace is missing or unreadable. */
export const recoverable = (key) => readSnapshots(key).find((s) => s.items > 0) ?? null;
