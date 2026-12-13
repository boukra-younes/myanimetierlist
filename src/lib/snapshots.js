// Automatic snapshots kept in this browser, so people who never log in still have something to restore.
// A snapshot is taken of the state BEFORE a change, at most every 15 minutes, or right before a change that removes
// more than half of the anime. Only the newest LOCAL_KEEP are kept.
import { itemCount, pickBoard, sortedListIds } from "../../shared/schema.js";

export const LOCAL_KEEP = 5;
export const LOCAL_EVERY_MS = 15 * 60 * 1000;
const KEY = "mal-tierlist-snapshots-v2";

const totals = (ws) => Object.values(ws.lists).reduce((n, l) => n + itemCount(l), 0);

// Identity of what a workspace CONTAINS (not when it was edited), so undo/redo round trips don't create duplicates.
function contentKey(ws) {
  const text = sortedListIds(ws).map((id) => JSON.stringify([id, ws.lists[id].title, pickBoard(ws.lists[id])])).join("\n");
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return `${text.length}:${h >>> 0}`;
}

/** Pure: returns the same array when nothing should be added, otherwise a new, trimmed array (newest first). */
export function planSnapshot(snaps, prevWs, nextWs, now = Date.now()) {
  const before = totals(prevWs);
  if (before === 0) return snaps;
  const after = totals(nextWs);
  const last = snaps.find((x) => !x.manual);
  const due = !last || now - last.at > LOCAL_EVERY_MS;
  const bigDrop = before >= 10 && after < before / 2;
  if (!due && !bigDrop) return snaps;
  const sig = contentKey(prevWs);
  if (snaps.some((x) => x.sig === sig)) return snaps;
  const auto = [{ at: now, lists: Object.keys(prevWs.lists).length, items: before, sig, ws: prevWs }, ...snaps.filter((x) => !x.manual)].slice(0, LOCAL_KEEP);
  return [...auto, ...snaps.filter((x) => x.manual)].sort((a, b) => b.at - a.at);
}

export const MANUAL_KEEP = 5;

/** Pure: "Back up now". Manual backups are kept separately from automatic ones, so they are never pushed out by them. */
export function addManualSnapshot(snaps, ws, now = Date.now()) {
  const manual = [{ at: now, lists: Object.keys(ws.lists).length, items: totals(ws), sig: contentKey(ws), manual: true, ws }, ...snaps.filter((x) => x.manual && x.sig !== contentKey(ws))].slice(0, MANUAL_KEEP);
  const auto = snaps.filter((x) => !x.manual).slice(0, LOCAL_KEEP);
  return [...manual, ...auto].sort((a, b) => b.at - a.at);
}

export function loadSnapshots() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(raw) ? raw.filter((s) => s && typeof s.at === "number" && s.ws && s.ws.lists) : [];
  } catch { return []; }
}

/** Storage is small: if the browser refuses, drop the oldest snapshot and try again. Returns what was kept. */
export function saveSnapshots(snaps) {
  let list = snaps;
  while (list.length) {
    try { localStorage.setItem(KEY, JSON.stringify(list)); return list; } catch { list = list.slice(0, -1); }
  }
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  return [];
}
