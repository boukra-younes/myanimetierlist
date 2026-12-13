// Rule-based recommendations. Pure: the same list and metadata always give the same answer, and every
// recommendation carries the reasons it was picked. No external AI, and no facts beyond what the APIs returned.

export const MAX_SEEDS = 30;

/** How much someone likes each show in the list, from -1 (didn't) to about 1.1 (loved). */
export function affinities(list) {
  const tierAt = new Map();
  const n = list.tiers.length;
  list.tiers.forEach((t, i) => {
    const value = n > 1 ? 1 - (1.5 * i) / (n - 1) : 1; // top tier 1, bottom tier -0.5
    for (const id of t.items) tierAt.set(id, { value, name: t.name });
  });
  const out = new Map();
  for (const item of Object.values(list.items)) {
    const tier = tierAt.get(item.id);
    const signals = [];
    if (tier) signals.push(tier.value);
    if (item.score > 0) signals.push((item.score - 5.5) / 4.5);
    let value = signals.length ? signals.reduce((a, b) => a + b, 0) / signals.length : null;
    if (value === null) value = item.status === "Completed" ? 0.15 : item.status === "Watching" ? 0.2 : item.status === "Dropped" ? -0.3 : 0;
    else if (value > 0 && item.status === "Completed") value += 0.1;
    out.set(item.id, { value, tier: tier?.name || null, score: item.score || 0, completed: item.status === "Completed" });
  }
  return out;
}

/** The shows recommendations are built from: the best liked first. */
export function pickSeeds(list, max = MAX_SEEDS) {
  return [...affinities(list)]
    .filter(([id, a]) => a.value > 0 && /^\d+$/.test(id))
    .sort((a, b) => b[1].value - a[1].value || Number(a[0]) - Number(b[0]))
    .slice(0, max)
    .map(([id]) => +id);
}

/** Favourite genres and themes, weighted by how much each show that has them is liked. */
export function tasteProfile(list, meta = new Map()) {
  const genres = new Map();
  const themes = new Map();
  const add = (m, k, v) => m.set(k, (m.get(k) || 0) + v);
  for (const [id, a] of affinities(list)) {
    const info = meta.get(+id);
    for (const g of info?.genres?.length ? info.genres : list.items[id].genres || []) add(genres, g, a.value);
    for (const t of info?.themes || []) add(themes, t, a.value);
  }
  const top = (m, k) => [...m].filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, k)
    .map(([name, weight]) => ({ name, weight }));
  return { genres: top(genres, 5), themes: top(themes, 8) };
}

// how strongly each kind of link to a liked show counts, and how to say it
const LINKS = {
  SEQUEL: [1, "Sequel to"], PREQUEL: [0.75, "Prequel to"], SIDE_STORY: [0.55, "Side story of"], PARENT: [0.6, "Main story behind"],
  SPIN_OFF: [0.45, "Spin-off of"], ALTERNATIVE: [0.35, "Alternative version of"],
};

const describeSeed = (title, a) =>
  a.tier ? `${title} (in your ${a.tier} tier)` : a.score ? `${title} (you scored it ${a.score}/10)` : `${title} (${a.completed ? "completed" : "on your list"})`;

/** Weighted share of the favourites this show has, 0..1. */
const overlap = (have, favourites) => {
  const total = favourites.reduce((n, f) => n + f.weight, 0);
  const hits = favourites.filter((f) => have?.includes(f.name));
  return { hits: hits.map((h) => h.name), share: total ? hits.reduce((n, f) => n + f.weight, 0) / total : 0 };
};

/**
 * @param list       the open tier list
 * @param seeds      Map(malId -> media with relations and recommendations) for the liked shows
 * @param discovered well-rated shows from the favourite genres
 * @param dismissed  { [malId]: time }
 * @param malById    Map(malId -> MAL details), for MAL community scores where available
 */
export function recommend({ list, seeds = new Map(), discovered = [], dismissed = {}, malById = new Map(), limit = 24 }) {
  const liked = affinities(list);
  const profile = tasteProfile(list, seeds);
  const inList = (id) => !!list.items[String(id)];
  const found = new Map();

  const consider = (media) => {
    const id = media?.malId;
    if (!id || inList(id) || dismissed[String(id)] || media.adult) return null;
    if (media.status === "NOT_YET_RELEASED" || media.status === "CANCELLED" || media.format === "MUSIC") return null;
    let c = found.get(id);
    if (!c) found.set(id, (c = { media, links: [], fans: [] }));
    else c.media = { ...c.media, ...Object.fromEntries(Object.entries(media).filter(([, v]) => (Array.isArray(v) ? v.length : v != null && v !== ""))) };
    return c;
  };

  for (const [id, seed] of seeds) {
    const a = liked.get(String(id));
    if (!a || a.value <= 0) continue;
    const title = list.items[String(id)].title.startsWith("#") ? seed.title : list.items[String(id)].title;
    for (const r of seed.relations || []) {
      if (LINKS[r.relation]) consider(r)?.links.push({ kind: r.relation, weight: LINKS[r.relation][0] * a.value, seed: describeSeed(title, a) });
    }
    for (const r of seed.recommendations || []) {
      if (r.rating <= 0) continue;
      const strength = Math.min(1, Math.log10(1 + r.rating) / 3); // community up-votes, flattened
      consider(r.media)?.fans.push({ weight: a.value * (0.4 + 0.6 * strength), seed: describeSeed(title, a) });
    }
  }
  for (const media of discovered) consider(media);

  const out = [];
  for (const [id, c] of found) {
    const { media } = c;
    const linked = c.links.length > 0;
    // don't suggest season 3 to someone who hasn't seen season 2
    if (!linked && (media.relations || []).some((r) => r.relation === "PREQUEL" && r.malId && !inList(r.malId))) continue;

    const genres = overlap(media.genres, profile.genres);
    const themes = overlap(media.themes, profile.themes);
    if (!linked && !c.fans.length && !themes.hits.length && genres.hits.length < Math.min(2, profile.genres.length || 2)) continue;

    c.links.sort((x, y) => y.weight - x.weight);
    c.fans.sort((x, y) => y.weight - x.weight);
    const malScore = malById.get(id)?.score || null;
    const community = malScore ?? (media.alScore ? media.alScore / 10 : null);

    const relationPoints = linked ? 5 * c.links[0].weight : 0;
    const fanPoints = Math.min(5, c.fans.reduce((n, f) => n + 1.8 * f.weight, 0));
    const score = relationPoints + fanPoints + 2 * genres.share + 2.5 * themes.share + (community ? (community - 7) * 0.7 : 0);
    if (score <= 0) continue;

    const reasons = [];
    if (linked) reasons.push(`${LINKS[c.links[0].kind][1]} ${c.links[0].seed}`);
    if (c.fans.length) {
      const more = c.fans.length - 1;
      reasons.push(`AniList users recommend it to fans of ${c.fans[0].seed}${more ? ` and ${more} more you liked` : ""}`);
    }
    if (genres.hits.length) reasons.push(`Your favourite genres: ${genres.hits.slice(0, 3).join(", ")}`);
    if (themes.hits.length) reasons.push(`Themes you rank highly: ${themes.hits.slice(0, 3).join(", ")}`);
    if (malScore) reasons.push(`MAL score ${malScore.toFixed(2)}`);
    else if (media.alScore) reasons.push(`AniList average ${media.alScore}%`);

    out.push({ media, score, reasons, malScore, linked });
  }
  out.sort((a, b) => b.score - a.score || a.media.malId - b.media.malId);

  // sequels and side stories score high: keep them to 60% so genre and theme finds aren't crowded out
  const others = out.filter((r) => !r.linked).length;
  let room = Math.max(Math.ceil(limit * 0.6), limit - others);
  return out.filter((r) => !r.linked || room-- > 0).slice(0, limit);
}
