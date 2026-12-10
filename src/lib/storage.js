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

/** Returns false when the browser refused the write (storage full or disabled). */
export function saveWorkspace(ws) {
  try { localStorage.setItem(V2, JSON.stringify(ws)); return true; } catch { return false; }
}
