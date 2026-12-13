// Statistics for one list. Everything is computed from the list's own data; unknown values are left out, never guessed.

const average = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const countBy = (values) => {
  const m = new Map();
  for (const v of values) m.set(v, (m.get(v) || 0) + 1);
  return [...m].map(([label, count]) => ({ label, count }));
};
const byCount = (a, b) => b.count - a.count || String(a.label).localeCompare(String(b.label));

export function computeStats(list) {
  const items = Object.values(list.items);
  const scored = items.filter((i) => i.score > 0);
  const ranked = list.tiers.reduce((n, t) => n + t.items.length, 0);
  const extreme = (pick) => {
    if (!scored.length) return { score: null, items: [] };
    const score = pick(...scored.map((i) => i.score));
    return { score, items: scored.filter((i) => i.score === score).sort((a, b) => a.title.localeCompare(b.title)) };
  };
  return {
    total: items.length,
    ranked,
    unranked: items.length - ranked,
    scoredCount: scored.length,
    averageScore: average(scored.map((i) => i.score)),
    highest: extreme(Math.max),
    lowest: extreme(Math.min),
    tiers: list.tiers.map((t) => {
      const scores = t.items.map((id) => list.items[id]?.score).filter((s) => s > 0);
      return {
        id: t.id, name: t.name, color: t.color, count: t.items.length,
        percent: ranked ? (t.items.length / ranked) * 100 : 0, // share of ranked shows
        averageScore: average(scores), scoredCount: scores.length,
      };
    }),
    statuses: countBy(items.map((i) => i.status || "Unknown")).sort(byCount),
    // a show can have several genres, so these counts add up to more than the total
    genres: countBy(items.flatMap((i) => i.genres || [])).sort(byCount),
    genreKnown: items.filter((i) => i.genres?.length).length,
    years: countBy(items.filter((i) => i.year).map((i) => i.year)).sort((a, b) => a.label - b.label),
    yearKnown: items.filter((i) => i.year).length,
  };
}
