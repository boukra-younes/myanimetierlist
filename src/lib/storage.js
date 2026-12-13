// This browser's copy of the workspace (localStorage). The old single-list key is only ever READ, never changed,
// so it stays behind as an untouched backup of the pre-v2 data.
import { createWorkspace, migrateAny } from "../../shared/schema.js";

const V1 = "mal-tierlist-v1";
const V2 = "mal-tierlist-workspace-v2";

export function loadWorkspace() {
  for (const key of [V2, V1]) {
    let raw = null;
    try { raw = localStorage.getItem(key); } catch { return createWorkspace(); }
    if (!raw) continue;
    try {
      return migrateAny(JSON.parse(raw)).ws;
    } catch {
      // Unreadable data: keep a copy for recovery instead of silently overwriting it on the next save.
      try { localStorage.setItem(`${key}-unreadable`, raw); } catch { /* ignore */ }
    }
  }
  return createWorkspace();
}

/** Data this browser held but couldn't read (kept untouched by loadWorkspace), so the person can download it. */
export function findUnreadable() {
  const out = [];
  for (const key of [V2, V1]) {
    try { const raw = localStorage.getItem(`${key}-unreadable`); if (raw) out.push({ key: `${key}-unreadable`, raw }); } catch { /* ignore */ }
  }
  return out;
}
export const dropUnreadable = (key) => { try { localStorage.removeItem(key); } catch { /* ignore */ } };

/**
 * A different account logged in on this browser: put the previous person's data aside and bring back the new
 * person's, if they were here before. Returns the workspace and snapshots to carry on with.
 */
export function switchOwner(prevId, nextId, current, snapshots) {
  const key = (id) => `mal-tierlist-owner-${id}`;
  try { localStorage.setItem(key(prevId), JSON.stringify({ ws: current, snapshots })); } catch { /* their account still has it */ }
  try {
    const stash = JSON.parse(localStorage.getItem(key(nextId)));
    if (stash) return { ws: migrateAny(stash.ws).ws, snapshots: stash.snapshots || [] };
  } catch { /* unreadable stash: start clean */ }
  return { ws: createWorkspace(), snapshots: [] };
}

/** Returns false when the browser refused the write (storage full or disabled). */
export function saveWorkspace(ws) {
  try { localStorage.setItem(V2, JSON.stringify(ws)); return true; } catch { return false; }
}
