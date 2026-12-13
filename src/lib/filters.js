// Searching, filtering and sorting one list. Pure and read-only: rankings are never touched.

export const NO_FILTERS = { q: "", score: "any", status: "", genre: "", year: "", ranked: "all", sort: "title" };

/**
 * MAL member counts and AniList popularity are on different scales, so they are never compared:
 * use whichever the list has more of.
 */
export function popularityKey(list) {
  const items = Object.values(list.items);
  const mal = items.filter((i) => i.members).length;
  const al = items.filter((i) => i.alPopularity).length;
  if (!mal && !al) return null;
  return mal >= al ? "members" : "alPopularity";
}

export function facets(list) {
  const items = Object.values(list.items);
  const uniq = (xs) => [...new Set(xs)];
  return {
    statuses: uniq(items.map((i) => i.status).filter(Boolean)).sort(),
    genres: uniq(items.flatMap((i) => i.genres || [])).sort(),
    years: uniq(items.map((i) => i.year).filter(Boolean)).sort((a, b) => b - a),
  };
}

export function filterItems(list, filters = NO_FILTERS) {
  const f = { ...NO_FILTERS, ...filters };
  const tierOf = new Map();
  for (const t of list.tiers) for (const id of t.items) tierOf.set(id, t);
  const q = f.q.trim().toLowerCase();
  const out = Object.values(list.items).filter((i) =>
    (!q || i.title.toLowerCase().includes(q)) &&
    (f.score === "any" || (f.score === "none" ? !(i.score > 0) : i.score >= +f.score)) &&
    (!f.status || i.status === f.status) &&
    (!f.genre || !!i.genres?.includes(f.genre)) &&
    (!f.year || i.year === +f.year) &&
    (f.ranked === "all" || (f.ranked === "ranked") === tierOf.has(i.id)));

  const title = (a, b) => a.title.localeCompare(b.title);
  const pop = popularityKey(list);
  const desc = (key) => (a, b) => (b[key] || 0) - (a[key] || 0) || title(a, b); // unknown values go last
  const sorters = { title, score: desc("score"), popularity: pop ? desc(pop) : title };
  return out.sort(sorters[f.sort] || title).map((item) => ({ item, tier: tierOf.get(item.id) || null }));
}

/** Newest first by "addedAt" (imported) or "rankedAt" (moved into a tier). */
export function recent(list, field, n = 10) {
  const inTier = new Set(list.tiers.flatMap((t) => t.items));
  return Object.values(list.items)
    .filter((i) => i[field] && (field !== "rankedAt" || inTier.has(i.id)))
    .sort((a, b) => b[field] - a[field])
    .slice(0, n);
}

export function pickRandom(list, scope = "unranked", avoid = null, random = Math.random) {
  let ids = scope === "unranked" ? list.pool : Object.keys(list.items);
  if (ids.length > 1) ids = ids.filter((id) => id !== avoid);
  return ids.length ? ids[Math.floor(random() * ids.length)] : null;
}
