// Statistics for one list, or for all lists. Everything is computed from the lists' own data:
// unknown values are left out and counted as "unknown", never guessed and never treated as zero.

const average = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const countBy = (values) => {
  const m = new Map();
  for (const v of values) m.set(v, (m.get(v) || 0) + 1);
  return [...m].map(([label, count]) => ({ label, count }));
};
const byCount = (a, b) => b.count - a.count || String(a.label).localeCompare(String(b.label));
const hasScore = (i) => i.score > 0; // 0 means "not scored" on MAL
export const FORMAT_NAMES = { TV: "TV", TV_SHORT: "TV short", MOVIE: "Movie", SPECIAL: "Special", OVA: "OVA", ONA: "ONA", MUSIC: "Music" };

/** Scores 1..10 → counts. Unscored shows are not in it. */
export function histogram(scores) {
  const bins = Array.from({ length: 10 }, (_, i) => ({ score: i + 1, count: 0 }));
  for (const s of scores) if (s >= 1 && s <= 10) bins[Math.round(s) - 1].count++;
  return bins;
}

const decadeOf = (y) => `${Math.floor(y / 10) * 10}s`;

/** Metadata shared by one list and by "all lists". `items` must already be unique shows. */
function metadataStats(items) {
  const known = (pick) => items.filter((i) => pick(i)?.length || pick(i) > 0).length;
  return {
    genres: countBy(items.flatMap((i) => i.genres || [])).sort(byCount),
    genreKnown: known((i) => i.genres),
    years: countBy(items.filter((i) => i.year).map((i) => i.year)).sort((a, b) => a.label - b.label),
    decades: countBy(items.filter((i) => i.year).map((i) => decadeOf(i.year))).sort((a, b) => a.label.localeCompare(b.label)),
    yearKnown: known((i) => i.year),
    studios: countBy(items.flatMap((i) => i.studios || [])).sort(byCount),
    studioKnown: known((i) => i.studios),
    formats: countBy(items.filter((i) => i.format).map((i) => FORMAT_NAMES[i.format] || i.format)).sort(byCount),
    formatKnown: items.filter((i) => i.format).length,
  };
}

function scoreStats(items) {
  const scored = items.filter(hasScore);
  const sorted = [...scored].sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  const extreme = (pick) => {
    if (!scored.length) return { score: null, items: [] };
    const score = pick(...scored.map((i) => i.score));
    return { score, items: scored.filter((i) => i.score === score).sort((a, b) => a.title.localeCompare(b.title)) };
  };
  return {
    scoredCount: scored.length,
    unscoredCount: items.length - scored.length,
    averageScore: average(scored.map((i) => i.score)),
    highest: extreme(Math.max),
    lowest: extreme(Math.min),
    histogram: histogram(scored.map((i) => i.score)),
    top: sorted.slice(0, 5),
    bottom: sorted.slice(-5).reverse(),
  };
}

/** One tier list. */
export function computeStats(list) {
  const items = Object.values(list.items);
  const ranked = list.tiers.reduce((n, t) => n + t.items.length, 0);
  const tiers = list.tiers.map((t) => {
    const ts = t.items.map((id) => list.items[id]).filter(Boolean);
    const scores = ts.filter(hasScore).map((i) => i.score);
    return {
      id: t.id, name: t.name, color: t.color, count: ts.length,
      percent: ranked ? (ts.length / ranked) * 100 : 0, // share of ranked shows
      averageScore: average(scores), scoredCount: scores.length, histogram: histogram(scores),
    };
  });
  const filled = tiers.filter((t) => t.count > 0);
  return {
    total: items.length,
    ranked,
    unranked: items.length - ranked,
    rankedPercent: items.length ? (ranked / items.length) * 100 : 0,
    ...scoreStats(items),
    tiers,
    // ties are reported as ties instead of picking one arbitrarily
    mostTiers: filled.length ? tiers.filter((t) => t.count === Math.max(...filled.map((x) => x.count))) : [],
    leastTiers: filled.length > 1 ? tiers.filter((t) => t.count === Math.min(...filled.map((x) => x.count))) : [],
    statuses: countBy(items.map((i) => i.status || "Unknown")).sort(byCount),
    ...metadataStats(items),
  };
}

/** Every list at once. Tiers differ per list, so only list-independent numbers are combined (each show counted once). */
export function computeAllStats(lists) {
  const unique = new Map();
  for (const l of lists) for (const i of Object.values(l.items)) if (!unique.has(i.id)) unique.set(i.id, i);
  const items = [...unique.values()];
  const rankedIds = new Set(lists.flatMap((l) => l.tiers.flatMap((t) => t.items)));
  return {
    listCount: lists.length,
    total: items.length,
    placements: lists.reduce((n, l) => n + Object.keys(l.items).length, 0),
    ranked: rankedIds.size,
    unranked: items.length - rankedIds.size,
    rankedPercent: items.length ? (rankedIds.size / items.length) * 100 : 0,
    ...scoreStats(items),
    statuses: countBy(items.map((i) => i.status || "Unknown")).sort(byCount),
    perList: lists.map((l) => {
      const n = Object.keys(l.items).length;
      const r = l.tiers.reduce((k, t) => k + t.items.length, 0);
      return { id: l.id, title: l.title, total: n, ranked: r, percent: n ? (r / n) * 100 : 0 };
    }),
    ...metadataStats(items),
  };
}

/** Tier position of a score on this list's own tiers: 10 → top tier, 1 → bottom (the same rule as "Auto-fill from my scores"). */
export const expectedTierIndex = (score, tierCount) => Math.min(tierCount - 1, Math.max(0, Math.round(((10 - score) / 9) * (tierCount - 1))));

const MIN_SAMPLE = 5;

/** Descriptive observations from the ranking itself. Each one needs enough data, otherwise it is simply not shown. */
export function computeInsights(list) {
  const n = list.tiers.length;
  const placed = [];
  list.tiers.forEach((t, idx) => t.items.forEach((id) => list.items[id] && placed.push({ item: list.items[id], idx })));
  const out = { rankedCount: placed.length, tierCount: n, enough: placed.length >= MIN_SAMPLE && n >= 2 };

  // placement vs score
  const withScore = placed.filter((p) => hasScore(p.item));
  const gap = withScore.map((p) => ({ item: p.item, tier: list.tiers[p.idx], diff: expectedTierIndex(p.item.score, n) - p.idx }));
  const threshold = Math.max(2, Math.ceil(n / 4));
  out.higher = n >= 2 ? gap.filter((g) => g.diff >= threshold).sort((a, b) => b.diff - a.diff || a.item.title.localeCompare(b.item.title)).slice(0, 5) : [];
  out.lower = n >= 2 ? gap.filter((g) => g.diff <= -threshold).sort((a, b) => a.diff - b.diff || a.item.title.localeCompare(b.item.title)).slice(0, 5) : [];
  out.scoredRanked = withScore.length;

  // genres in the upper / lower third of the tiers
  const third = Math.max(1, Math.floor(n / 3));
  const group = (from, to) => {
    const ps = placed.filter((p) => p.idx >= from && p.idx < to && p.item.genres?.length);
    return { shows: ps.length, genres: countBy(ps.flatMap((p) => p.item.genres)).sort(byCount).slice(0, 5).map((g) => ({ ...g, percent: (g.count / ps.length) * 100 })) };
  };
  out.topGenres = n >= 2 ? { ...group(0, third), tiers: list.tiers.slice(0, third).map((t) => t.name) } : { shows: 0, genres: [], tiers: [] };
  out.bottomGenres = n >= 2 ? { ...group(n - third, n), tiers: list.tiers.slice(n - third).map((t) => t.name) } : { shows: 0, genres: [], tiers: [] };

  // average score, top vs bottom third
  const avgOf = (from, to) => average(withScore.filter((p) => p.idx >= from && p.idx < to).map((p) => p.item.score));
  out.topAverage = n >= 2 ? avgOf(0, third) : null;
  out.bottomAverage = n >= 2 ? avgOf(n - third, n) : null;

  // release decades of ranked shows, with the average tier position (1 = top) of each
  const byDecade = new Map();
  for (const p of placed) if (p.item.year) { const d = decadeOf(p.item.year); (byDecade.get(d) || byDecade.set(d, []).get(d)).push(p.idx + 1); }
  out.decades = [...byDecade].sort(([a], [b]) => a.localeCompare(b)).map(([label, pos]) => ({ label, count: pos.length, averagePosition: average(pos) }));
  return out;
}
