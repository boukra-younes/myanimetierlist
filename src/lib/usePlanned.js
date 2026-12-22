import { useEffect, useMemo, useState } from 'react';
import { getLinks } from './anilist.js';
import { genreTaste, planned, storyOf } from './upnext.js';
import { useCards } from './useCards.js';

const NONE = [];

/** Every Plan to Watch show with its length, score, place in its story and how well it fits; loads only while `enabled`. */
export function usePlanned(list, watchlist, enabled) {
  const ids = useMemo(() => (enabled ? Object.keys(watchlist) : NONE), [enabled, watchlist]);
  const { cards, done, total } = useCards(ids);
  const [links, setLinks] = useState(null);
  const key = [...ids].sort().join(',');
  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    getLinks(key.split(',')).then((l) => live && setLinks(l), () => {});
    return () => { live = false; };
  }, [key]);
  const taste = useMemo(() => (enabled ? genreTaste(list) : new Map()), [enabled, list]);
  const shows = useMemo(() => {
    const tier = new Map(list.tiers.flatMap((t, i) => t.items.map((id) => [id, i])));
    const tierOf = (id) => [tier.get(id) ?? -1, list.tiers.length];
    return ids.map((id) => planned(watchlist[id], { card: cards.get(id), taste, story: storyOf(id, links, list.items, watchlist), watchlist, tierOf }));
  }, [ids, watchlist, cards, taste, links, list]);
  return { shows, loading: done < total || (enabled && ids.length > 0 && total === 0) };
}
