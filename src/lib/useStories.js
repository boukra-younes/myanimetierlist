import { useEffect, useState } from 'react';
import { loadStories } from './seasons.js';

const AT_ONCE = 30;
const known = new Map(); // id -> story, for as long as the page is open
const pick = (ids) => new Map(ids.filter((id) => known.has(id)).map((id) => [id, known.get(id)]));

/** Watch time of the whole story each show is part of: Map of id -> story (see seasons.js). The first ids are looked up first. */
export function useStories(ids) {
  const key = ids.join(',');
  const [stories, setStories] = useState(() => pick(ids));
  useEffect(() => {
    let live = true;
    const all = key ? key.split(',') : [];
    setStories(pick(all));
    const need = all.filter((id) => !known.has(id));
    (async () => {
      for (let i = 0; live && i < need.length; i += AT_ONCE) {
        const found = await loadStories(need.slice(i, i + AT_ONCE)).catch(() => null);
        if (!found) return; // the sources are down: no totals this time
        for (const [id, story] of found) known.set(id, story);
        if (live && found.size) setStories(pick(all));
      }
    })();
    return () => { live = false; };
  }, [key]);
  return stories;
}
