import { useEffect, useState } from 'react';
import { loadCards } from './cards.js';

const EVERY = 400; // a page with thousands of shows would otherwise redo all its sums after every chunk of a hundred

/** Cards for `ids`, loading in the background: { cards, done, total, failed }. */
export function useCards(ids) {
  const key = [...new Set(ids)].sort().join(',');
  const [state, setState] = useState({ cards: new Map(), done: 0, total: 0, failed: 0 });
  useEffect(() => {
    if (!key) { setState({ cards: new Map(), done: 0, total: 0, failed: 0 }); return undefined; }
    let live = true;
    let last = 0, waiting = null, timer = null;
    const show = (done, total, cards) => { last = Date.now(); waiting = null; setState((s) => ({ ...s, done, total, cards })); };
    loadCards(key.split(','), (done, total, cards) => {
      if (!live) return;
      const wait = EVERY - (Date.now() - last);
      if (done >= total || wait <= 0) { clearTimeout(timer); timer = null; show(done, total, cards); return; }
      waiting = [done, total, cards]; // the newest figures are shown once the pause is over
      if (!timer) timer = setTimeout(() => { timer = null; if (live && waiting) show(...waiting); }, wait);
    }).then(
      ({ cards, failed }) => { clearTimeout(timer); if (live) setState((s) => ({ ...s, cards, failed })); },
      () => live && setState((s) => ({ ...s, failed: s.total })),
    );
    return () => { live = false; clearTimeout(timer); };
  }, [key]);
  return state;
}
