// Which suggestions the swipe view may show.
export const FORMATS = ["TV", "MOVIE", "OVA", "ONA", "SPECIAL", "TV_SHORT"];

/** Keeps shows that can be added (they need a MAL id) and that the person hasn't already dealt with. */
export function usable(candidates, { list, skipped = {}, seen = new Set(), includeListed = false }) {
  const out = [];
  const dup = new Set();
  for (const m of candidates) {
    if (!m?.malId || dup.has(m.malId) || seen.has(m.malId) || skipped[m.malId]) continue;
    if (!includeListed && list.items[String(m.malId)]) continue;
    dup.add(m.malId);
    out.push(m);
  }
  return out;
}

/** Variables for AniList; unset filters are left out entirely rather than sent as empty values. */
export const browseVars = ({ genre, year, format }, page) => ({
  page,
  ...(genre ? { genre } : {}),
  ...(+year ? { year: +year } : {}),
  ...(format ? { format } : {}),
});

/** Undoing a swipe: "skip" un-skips; "add" removes the show again, but only if that swipe is what put it there. */
export const undoPlan = (entry, list) => {
  if (entry.action === "skip") return { unskip: entry.id };
  const it = list.items[entry.id];
  const untouched = it && list.pool.includes(entry.id) && entry.addedNew;
  return untouched ? { remove: entry.id } : { keep: true };
};
