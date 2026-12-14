// Rule-based, explainable recommendations.
const RELATIONS = { SEQUEL: ['Sequel to', 3], PREQUEL: ['Prequel to', 2.5], SIDE_STORY: ['Side story of', 2] };
const STATUS_WEIGHT = { completed: 0.05, watching: 0, on_hold: -0.1, dropped: -0.35, plan_to_watch: 0 };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** How much a show is liked: -0.5..1, or null when there is no evidence. */
export function affinity(item, tierIndex, tierCount) {
  const signals = [];
  if (tierIndex >= 0) signals.push(1 - (tierCount > 1 ? tierIndex / (tierCount - 1) : 0) * 1.5);
  if (item.score) signals.push(clamp((item.score - 6) / 4, -0.5, 1));
  if (!signals.length) {
    if (item.status !== 'completed') return null;
    signals.push(0.15);
  }
  return clamp(signals.reduce((a, b) => a + b, 0) / signals.length + STATUS_WEIGHT[item.status], -0.5, 1);
}

export function pickSeeds(list, max = 30) {
  const tierIndex = new Map(list.tiers.flatMap((t, i) => t.items.map((id) => [id, i])));
  return Object.values(list.items)
    .map((item) => {
      const index = tierIndex.get(item.id) ?? -1;
      return { id: item.id, title: item.title, weight: affinity(item, index, list.tiers.length), tier: list.tiers[index]?.name };
    })
    .filter((s) => s.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.title.localeCompare(b.title))
    .slice(0, max);
}

function profile(links, seeds, key) {
  const weights = new Map();
  for (const { seed } of links) {
    const w = seeds.get(seed.id)?.weight ?? 0;
    for (const name of seed[key]) weights.set(name, (weights.get(name) ?? 0) + w);
  }
  const top = Math.max(0, ...weights.values());
  return new Map([...weights].map(([k, v]) => [k, top ? v / top : 0]));
}
const share = (names, weights) => (names.length ? names.reduce((s, n) => s + (weights.get(n) ?? 0), 0) / names.length : 0);

export function recommend(seedList, links, excluded, limit = 40, extra = []) {
  const seeds = new Map(seedList.map((s) => [s.id, s]));
  const genres = profile(links, seeds, 'genres');
  const themes = profile(links, seeds, 'themes');
  const found = new Map();
  const entry = (show) => {
    if (excluded.has(show.id)) return null;
    if (!found.has(show.id)) found.set(show.id, { show, relation: 0, fans: 0, why: [], likedBy: [] });
    return found.get(show.id);
  };
  for (const link of links) {
    const seed = seeds.get(link.seed.id);
    if (!seed) continue;
    for (const { type, show } of link.relations) {
      const rule = RELATIONS[type];
      const c = rule && entry(show);
      if (!c) continue;
      const points = rule[1] * seed.weight;
      // AniList says what the related show is to the seed.
      if (points > c.relation) { c.relation = points; c.why[0] = `${rule[0]} ${seed.title} (${seed.tier ? `in your ${seed.tier} tier` : 'you liked it'})`; }
    }
    for (const show of link.liked) {
      const c = entry(show);
      if (c) { c.fans += seed.weight; c.likedBy.push(seed.title); }
    }
  }
  for (const show of extra) entry(show);
  const scored = [...found.values()].map((c) => {
    const genre = share(c.show.genres, genres) * 1.5;
    const theme = share(c.show.themes, themes);
    const community = c.show.anilistScore ? clamp((c.show.anilistScore - 70) / 20, -1, 1) : 0;
    const why = [...c.why];
    if (c.likedBy.length) why.push(`AniList users recommend it to fans of ${c.likedBy.slice(0, 2).join(' and ')}`);
    const favourite = c.show.genres.filter((g) => (genres.get(g) ?? 0) >= 0.5).slice(0, 3);
    if (favourite.length) why.push(`Your favourite genres: ${favourite.join(', ')}`);
    if (c.show.anilistScore) why.push(`AniList average ${c.show.anilistScore}%`);
    return { show: c.show, why, likedBy: c.likedBy, related: c.relation > 0, score: c.relation + Math.min(3, c.fans) + genre + theme + community };
  }).sort((a, b) => b.score - a.score);

  // Related entries take at most 60% so there is variety.
  const cap = Math.floor(limit * 0.6);
  let related = 0;
  return scored.filter((r) => !r.related || ++related <= cap).slice(0, limit);
}
