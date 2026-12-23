import { useEffect, useMemo, useState } from 'react';
import { getLinks, getSeriesRecords } from './anilist.js';
import { genreTaste, mutual, planned, storyOf } from './upnext.js';
import { useCards } from './useCards.js';

const NONE = [];

/** Every Plan to Watch show with its length, score, place in its story and how well it fits; loads only while `enabled`.
 * Until a show's links are known it is not suggested (`suggest`), as it may be a sequel. */
export function usePlanned(list, watchlist, enabled) {
  const ids = useMemo(() => (enabled ? Object.keys(watchlist) : NONE), [enabled, watchlist]);
  const { cards, done, total } = useCards(ids);
  const [links, setLinks] = useState(null);
  const [settled, setSettled] = useState(false); // nothing more is coming about the links
  const key = [...ids].sort().join(',');
  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    setSettled(false);
    (async () => {
      const wanted = key.split(',');
      const found = await getLinks(wanted);
      if (live) setLinks(mutual(found));
      const missing = wanted.filter((id) => !found.get(id)?.f); // not in the app's own database: AniList knows
      if (!live || !missing.length) return;
      await getSeriesRecords(missing, undefined, () => {});
      const all = await getLinks(wanted);
      if (live) setLinks(mutual(all));
    })().catch(() => {}).finally(() => live && setSettled(true));
    return () => { live = false; };
  }, [key]);
  const taste = useMemo(() => (enabled ? genreTaste(list) : new Map()), [enabled, list]);
  const shows = useMemo(() => {
    const tier = new Map(list.tiers.flatMap((t, i) => t.items.map((id) => [id, i])));
    const tierOf = (id) => [tier.get(id) ?? -1, list.tiers.length];
    return ids.map((id) => planned(watchlist[id], { card: cards.get(id), taste, story: storyOf(id, links, list.items, watchlist), sure: !!links?.get(id)?.f, watchlist, tierOf }));
  }, [ids, watchlist, cards, taste, links, list]);
  return { shows, settled, loading: done < total || (enabled && ids.length > 0 && total === 0) };
}
