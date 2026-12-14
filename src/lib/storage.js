// Browser persistence. Unreadable data is set aside, never overwritten.
import { emptyWorkspace, migrateAny } from '../../shared/schema.js';

export const BASE_KEY = 'mal-tierlist-workspace-v2';
export const V1_KEY = 'mal-tierlist-v1'; // never modified: it stays as a backup
export const keyFor = (owner) => (owner ? `${BASE_KEY}:${owner}` : BASE_KEY);

export function loadWorkspace(owner) {
  const key = keyFor(owner);
  let raw = null;
  try {
    raw = localStorage.getItem(key);
    if (raw === null && !owner) raw = localStorage.getItem(V1_KEY);
    if (raw === null) return { ws: emptyWorkspace(), found: false };
    const ws = migrateAny(JSON.parse(raw));
    if (ws) return { ws, found: true };
  } catch { /* handled below */ }
  if (raw !== null) {
    try { localStorage.setItem(`${key}:unreadable`, raw); } catch { /* still offered for download from memory */ }
  }
  return { ws: emptyWorkspace(), found: false, unreadable: raw };
}

export function saveWorkspace(owner, ws) {
  try { localStorage.setItem(keyFor(owner), JSON.stringify(ws)); return true; } catch { return false; }
}

export const pref = {
  get: (k) => { try { return localStorage.getItem(`atl:${k}`); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(`atl:${k}`, v); } catch { /* preference only */ } },
};
