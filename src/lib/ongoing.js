// Which shows are still airing, for the small green "Ongoing" badge on covers. Filled from the show cards
// (this app's own database, which asks AniList) and from any show that already says how it airs.
import { useEffect, useSyncExternalStore } from 'react';
import { loadCards } from './cards.js';

const airing = new Set();
const listeners = new Set();
let version = 0;
let timer = null;

function changed() {
  if (timer) return;
  timer = setTimeout(() => { timer = null; version += 1; listeners.forEach((l) => l()); }, 0);
}

/** `cards`: Map or array of { id, airing } (airing: AniList's RELEASING, FINISHED, NOT_YET_RELEASED). */
export function noteAiring(cards) {
  let any = false;
  for (const c of cards instanceof Map ? cards.values() : cards) {
    if (!c || c.id == null || typeof c.airing !== 'string') continue;
    const id = String(c.id);
    const on = c.airing === 'RELEASING';
    if (on !== airing.has(id)) { if (on) airing.add(id); else airing.delete(id); any = true; }
  }
  if (any) changed();
}

export const isOngoing = (item) => (typeof item?.airing === 'string' ? item.airing === 'RELEASING' : airing.has(String(item?.id)));

const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
const snapshot = () => version;

/** True when the show is still airing; re-renders when that becomes known. */
export function useOngoing(item) {
  useSyncExternalStore(subscribe, snapshot, snapshot);
  return isOngoing(item);
}

/** Looks up how the shows air, a moment after the page is ready (cards are kept in the browser for days). */
export function useAiringOf(ids) {
  const key = [...new Set(ids.map(String))].sort().join(',');
  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    const go = () => { if (live) loadCards(key.split(',')).catch(() => {}); };
    const t = setTimeout(go, 1500);
    return () => { live = false; clearTimeout(t); };
  }, [key]);
}

export function resetOngoing() { airing.clear(); changed(); }
