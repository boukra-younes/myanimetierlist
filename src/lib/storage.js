// Browser persistence. Unreadable data is set aside, never overwritten.
import { emptyWorkspace, isSyncedPref, migrateAny } from '../../shared/schema.js';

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

// Preferences live in the browser as a copy. While someone is logged in, the ones the account keeps
// (see isSyncedPref) are also handed to `follow`, which stores them in the workspace; `hydrate` goes the other way.
let follow = null;
export const pref = {
  get: (k) => { try { return localStorage.getItem(`atl:${k}`); } catch { return null; } },
  set: (k, v) => {
    try { localStorage.setItem(`atl:${k}`, v); } catch { /* the account copy below still gets it */ }
    if (follow && isSyncedPref(k)) follow(k, String(v));
  },
  /** Start (or, with null, stop) telling `fn(key, value)` about every change to an account preference. */
  follow(fn) { follow = fn; return fn; },
  /** Stops telling `fn`, unless another one took over: the next account's page starts before the last one is gone. */
  unfollow(fn) { if (follow === fn) follow = null; },
  /** The account's values into this browser. True when something here changed. */
  hydrate(prefs) {
    let changed = false;
    for (const [k, e] of Object.entries(prefs ?? {})) {
      if (!isSyncedPref(k) || typeof e?.v !== 'string') continue;
      try {
        if (localStorage.getItem(`atl:${k}`) !== e.v) { localStorage.setItem(`atl:${k}`, e.v); changed = true; }
      } catch { /* not stored here */ }
    }
    return changed;
  },
  /** Account preferences this browser has but the account does not: [[key, value], ...]. */
  unsynced(prefs) {
    const out = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const name = localStorage.key(i);
        if (!name?.startsWith('atl:')) continue;
        const k = name.slice(4);
        if (isSyncedPref(k) && !prefs?.[k]) out.push([k, localStorage.getItem(name) ?? '']);
      }
    } catch { /* nothing to carry over */ }
    return out;
  },
};
