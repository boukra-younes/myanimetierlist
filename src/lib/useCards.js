import { useEffect, useState } from 'react';
import { loadCards } from './cards.js';

/** Cards for `ids`, loading in the background: { cards, done, total, failed }. */
export function useCards(ids) {
  const key = [...new Set(ids)].sort().join(',');
  const [state, setState] = useState({ cards: new Map(), done: 0, total: 0, failed: 0 });
  useEffect(() => {
    if (!key) { setState({ cards: new Map(), done: 0, total: 0, failed: 0 }); return undefined; }
    let live = true;
    loadCards(key.split(','), (done, total, cards) => live && setState((s) => ({ ...s, done, total, cards }))).then(
      ({ cards, failed }) => live && setState((s) => ({ ...s, cards, failed })),
      () => live && setState((s) => ({ ...s, failed: s.total })),
    );
    return () => { live = false; };
  }, [key]);
  return state;
}
