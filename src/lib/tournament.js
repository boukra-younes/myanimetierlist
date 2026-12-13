// Head-to-head ranking. The method is Elo: every show starts at 1500; after each choice the winner gains and the loser
// loses points, by more when the result was unexpected. A tie ("can't choose") moves both toward each other. Skips change
// nothing. The result is only a suggestion: nothing in your list changes until you apply it.
export const START = 1500;
const K = 32;

export const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function createTournament(ids, now = Date.now()) {
  return { v: 1, ids: [...new Set(ids.map(String))], results: [], skips: [], startedAt: now };
}

/** Comparisons worth making: about n·log2(n), never more than every pair. Enough for a stable order without asking for all pairs. */
export function target(n) {
  if (n < 2) return 0;
  return Math.min((n * (n - 1)) / 2, Math.max(n - 1, Math.ceil(n * Math.log2(n))));
}

export function ratings(t) {
  const r = new Map(t.ids.map((id) => [id, START]));
  const stats = new Map(t.ids.map((id) => [id, { wins: 0, losses: 0, ties: 0 }]));
  for (const { a, b, w } of t.results) {
    if (!r.has(a) || !r.has(b)) continue; // a show removed since
    const score = w === "a" ? 1 : w === "b" ? 0 : 0.5;
    const ea = 1 / (1 + 10 ** ((r.get(b) - r.get(a)) / 400));
    r.set(a, r.get(a) + K * (score - ea));
    r.set(b, r.get(b) + K * (1 - score - (1 - ea)));
    const sa = stats.get(a), sb = stats.get(b);
    if (w === "a") { sa.wins++; sb.losses++; } else if (w === "b") { sb.wins++; sa.losses++; } else { sa.ties++; sb.ties++; }
  }
  return { r, stats };
}

export const comparisons = (t) => t.results.length;
export const progress = (t) => {
  const goal = target(t.ids.length);
  return { done: t.results.length, goal, percent: goal ? Math.min(100, Math.round((t.results.length / goal) * 100)) : 100, skipped: t.skips.length };
};
export const finished = (t) => nextPair(t) === null || t.results.length >= target(t.ids.length);

/**
 * The next pair: among shows with the fewest comparisons, the two whose ratings are closest and that have not met
 * (or been skipped) before. Returns [a, b] or null when no new pair exists.
 */
export function nextPair(t) {
  const { r } = ratings(t);
  const seen = new Set([...t.results.map((x) => pairKey(x.a, x.b)), ...t.skips]);
  const count = new Map(t.ids.map((id) => [id, 0]));
  for (const x of t.results) { count.set(x.a, (count.get(x.a) || 0) + 1); count.set(x.b, (count.get(x.b) || 0) + 1); }
  const order = [...t.ids].sort((x, y) => count.get(x) - count.get(y) || r.get(x) - r.get(y) || (x < y ? -1 : 1));
  const pool = order.slice(0, Math.min(order.length, 24)); // keeps the search fast for big collections
  let best = null, bestGap = Infinity;
  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) {
      const a = pool[i], b = pool[j];
      if (seen.has(pairKey(a, b))) continue;
      const gap = Math.abs(r.get(a) - r.get(b)) + 40 * (count.get(a) + count.get(b));
      if (gap < bestGap) { best = [a, b]; bestGap = gap; }
    }
  }
  if (best) return best;
  // the least-compared shows have all met: widen the search to everyone
  for (let i = 0; i < order.length; i++) for (let j = i + 1; j < order.length; j++) if (!seen.has(pairKey(order[i], order[j]))) return [order[i], order[j]];
  return null;
}

export const record = (t, a, b, w) => ({ ...t, results: [...t.results, { a, b, w }] }); // w: "a" | "b" | "tie"
export const skip = (t, a, b) => ({ ...t, skips: [...t.skips, pairKey(a, b)] });
export const undoLast = (t) => ({ ...t, results: t.results.slice(0, -1) });

/** Best first. Shows with fewer than 2 comparisons are flagged: their place is a guess. */
export function ranking(t) {
  const { r, stats } = ratings(t);
  const n = new Map(t.ids.map((id) => [id, 0]));
  for (const x of t.results) { n.set(x.a, (n.get(x.a) || 0) + 1); n.set(x.b, (n.get(x.b) || 0) + 1); }
  return t.ids
    .map((id) => ({ id, rating: r.get(id), ...stats.get(id), compared: n.get(id), lowConfidence: n.get(id) < 2 }))
    .sort((a, b) => b.rating - a.rating || b.wins - a.wins || a.compared - b.compared || (a.id < b.id ? -1 : 1));
}

/** Weights for how many shows each tier gets. */
export const SHAPES = {
  even: (n) => Array(n).fill(1),
  pyramid: (n) => Array.from({ length: n }, (_, i) => i + 1), // small top tier, large bottom tier
};

/** Splits an ordered list into `tierCount` groups by weight: [[ids for top tier], [next tier], …]. */
export function distribute(order, tierCount, shape = "even") {
  if (tierCount < 1) return [];
  const w = (SHAPES[shape] || SHAPES.even)(tierCount);
  const total = w.reduce((a, b) => a + b, 0);
  const groups = [];
  let used = 0, acc = 0;
  for (let i = 0; i < tierCount; i++) {
    acc += w[i];
    const end = i === tierCount - 1 ? order.length : Math.round((acc / total) * order.length);
    groups.push(order.slice(used, end));
    used = end;
  }
  return groups;
}
