import { useCallback, useEffect, useRef, useState } from 'react';
import { getAiring } from './anilist.js';
import { loadCards } from './cards.js';
import { onAppLink } from './native.js';
import { pref } from './storage.js';
import { upNextOf } from './widgetData.js';
import { applyEdits, snapshotOf, suggest, widgetLink, widgetPlugin } from './widgets.js';

/**
 * Keeps the Android widgets and the page the same. `ready`: the account's own copy has arrived. `loading`: the lists
 * are being read. `edit`: how a change made on a widget is applied here (see applyEdits). `open({ show } | { view })`.
 * `saved`: { rev, all }, the saved account the lists are based on and whether everything here is in it.
 */
export function useWidgets({ ready, loading, ws, list, queue, user, malIds, saved, edit, open }) {
  const [widgets, setWidgets] = useState(null);
  const [taken, setTaken] = useState(false); // changes made on widgets while the app was closed are in
  const [suggestions, setSuggestions] = useState([]);
  const now = useRef({});
  now.current = { edit, open };
  useEffect(() => { widgetPlugin().then(setWidgets, () => {}); }, []);
  useEffect(() => onAppLink((url) => { const to = widgetLink(url); if (to) now.current.open(to); }), []);

  const taking = useRef(Promise.resolve());
  const take = useCallback(() => {
    taking.current = taking.current.then(async () => {
      const { edits, upTo } = await widgets.take();
      if (!edits?.length) return;
      applyEdits(edits, now.current.edit);
      await widgets.done(upTo);
    }).catch(() => {});
    return taking.current;
  }, [widgets]);
  useEffect(() => {
    if (!widgets || !ready) return undefined;
    take().then(() => setTaken(true));
    const back = () => { if (document.visibilityState === 'visible') take(); };
    document.addEventListener('visibilitychange', back);
    const listener = widgets.listen(take);
    return () => { document.removeEventListener('visibilitychange', back); listener.then?.((l) => l.remove()); };
  }, [widgets, ready, take]);

  // Suggestions wait until everything else has loaded.
  const seeded = Object.keys(list.items).length > 0;
  useEffect(() => {
    if (!widgets || !taken || loading) return undefined;
    let skipped = {};
    try { skipped = JSON.parse(pref.get('skipped')) ?? {}; } catch { /* none skipped */ }
    const timer = setTimeout(() => suggest({ list, watchlist: ws.watchlist, dismissed: ws.dismissed, malIds, skipped: Object.keys(skipped) }).then(setSuggestions, () => {}), 6000);
    return () => clearTimeout(timer);
  }, [widgets, taken, loading, seeded, user]); // eslint-disable-line react-hooks/exhaustive-deps

  // When episodes air can take a while to come; the lists do not wait for it.
  const [airing, setAiring] = useState({});
  const watching = Object.values(list.items).filter((i) => i.status === 'watching').map((i) => i.id).sort().join();
  useEffect(() => {
    if (!widgets || !taken || loading || !watching) return;
    getAiring(watching.split(',')).then(setAiring, () => {});
  }, [widgets, taken, loading, watching]);

  // The length and the kind of the shows that are up next.
  const [facts, setFacts] = useState({});
  const nextIds = widgets ? upNextOf({ list, watchlist: ws.watchlist, queue }).ids.join() : '';
  useEffect(() => {
    if (!widgets || !taken || loading || !nextIds) return;
    loadCards(nextIds.split(',')).then(({ cards }) => setFacts(Object.fromEntries(cards)), () => {});
  }, [widgets, taken, loading, nextIds]);

  const push = useRef(() => {});
  push.current = () => widgets.set(snapshotOf({ list, watchlist: ws.watchlist, queue, user, airing, facts, suggestions, rev: saved.rev, unsaved: !saved.all }));
  const due = useRef(null);
  const queued = queue.join(); // a new list each time it is worked out
  useEffect(() => {
    if (!widgets || !taken || loading) return undefined;
    if (document.visibilityState === 'hidden') { push.current().catch(() => {}); return undefined; } // no timers there
    due.current = setTimeout(() => { due.current = null; push.current().catch(() => {}); }, 1200);
    return () => clearTimeout(due.current);
  }, [widgets, taken, loading, list, ws.watchlist, queued, user, airing, facts, suggestions, saved.rev, saved.all]);
  useEffect(() => { // leaving the app: what is waiting goes now, as timers stop in the background
    if (!widgets) return undefined;
    const leave = () => { if (document.visibilityState === 'hidden' && due.current) { clearTimeout(due.current); due.current = null; push.current().catch(() => {}); } };
    document.addEventListener('visibilitychange', leave);
    return () => document.removeEventListener('visibilitychange', leave);
  }, [widgets]);
  return widgets;
}
