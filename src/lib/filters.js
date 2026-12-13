// Searching, filtering and sorting one list. Pure and read-only: rankings are never touched.

export const NO_FILTERS = { q: "", score: "any", status: "", genre: "", year: "", ranked: "all", tier: "", sort: "title" };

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
    (!q || i.title.toLowerCase().includes(q) || i.id === q.replace(/^#/, "") || (i.altTitles || []).some((a) => a.toLowerCase().includes(q))) &&
    (f.score === "any" || (f.score === "none" ? !(i.score > 0) : i.score >= +f.score)) &&
    (!f.status || i.status === f.status) &&
    (!f.genre || !!i.genres?.includes(f.genre)) &&
    (!f.year || i.year === +f.year) &&
    (!f.tier || (f.tier === "unranked" ? !tierOf.has(i.id) : tierOf.get(i.id)?.id === f.tier)) &&
    (f.ranked === "all" || (f.ranked === "ranked") === tierOf.has(i.id)));

  const title = (a, b) => a.title.localeCompare(b.title);
  const pop = popularityKey(list);
  const desc = (key) => (a, b) => (b[key] || 0) - (a[key] || 0) || title(a, b); // unknown values go last
  const sorters = { title, score: desc("score"), year: desc("year"), added: desc("addedAt"), ranked: desc("rankedAt"), popularity: pop ? desc(pop) : title };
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

/** The filters that are switched on, as { key, label } so each can be cleared on its own. */
export function activeFilters(list, f) {
  const tier = list.tiers.find((t) => t.id === f.tier);
  const out = [];
  if (f.q.trim()) out.push({ key: "q", label: `“${f.q.trim()}”` });
  if (f.score !== "any") out.push({ key: "score", label: f.score === "none" ? "Unscored" : `Score ${f.score}+` });
  if (f.status) out.push({ key: "status", label: f.status });
  if (f.genre) out.push({ key: "genre", label: f.genre });
  if (f.year) out.push({ key: "year", label: f.year });
  if (f.tier) out.push({ key: "tier", label: f.tier === "unranked" ? "Unranked" : `Tier ${tier?.name ?? "?"}` });
  if (f.ranked !== "all") out.push({ key: "ranked", label: f.ranked === "ranked" ? "Ranked" : "Unranked" });
  return out;
}
