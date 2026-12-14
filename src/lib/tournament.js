// Head-to-head ranking with Elo. State is the choice log; ratings are replayed from it.
export const START = 1500;
export const K = 32;

const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export const targetFor = (n) => (n < 2 ? 0 : Math.min(Math.ceil(n * Math.log2(n)), (n * (n - 1)) / 2));

export function standings(ids, log) {
  const table = Object.fromEntries(ids.map((id) => [id, { id, rating: START, compared: 0 }]));
  for (const { a, b, r } of log) {
    const x = table[a], y = table[b];
    if (r === 'skip' || !x || !y) continue;
    const expected = 1 / (1 + 10 ** ((y.rating - x.rating) / 400));
    const score = r === 'a' ? 1 : r === 'b' ? 0 : 0.5;
    x.rating += K * (score - expected);
    y.rating -= K * (score - expected);
    x.compared++;
    y.compared++;
  }
  return table;
}

/** Least-compared shows with the closest ratings, never repeating a pair. null when none are left. */
export function nextPair(ids, log) {
  const table = standings(ids, log);
  const used = new Set(log.map((c) => pairKey(c.a, c.b)));
  const order = [...ids].sort((a, b) => table[a].compared - table[b].compared);
  for (const a of order) {
    let best = null;
    for (const b of order) {
      if (a === b || used.has(pairKey(a, b))) continue;
      const rank = table[b].compared * 1e6 + Math.abs(table[a].rating - table[b].rating);
      if (!best || rank < best.rank) best = { b, rank };
    }
    if (best) return [a, best.b];
  }
  return null;
}

export const ranked = (ids, log) => Object.values(standings(ids, log)).sort((a, b) => b.rating - a.rating);

/** Splits ordered ids over tiers: 'even', or 'pyramid' (narrow top, wide bottom). */
export function distribute(ids, tierIds, shape) {
  const weights = tierIds.map((_, i) => (shape === 'pyramid' ? i + 1 : 1));
  const total = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map((w) => (w / total) * ids.length);
  const sizes = exact.map(Math.floor);
  const rest = exact.map((v, i) => [v - sizes[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  const spare = ids.length - sizes.reduce((x, y) => x + y, 0); // fewer than the number of tiers
  for (let k = 0; k < spare; k++) sizes[rest[k][1]]++;
  let at = 0;
  return Object.fromEntries(tierIds.map((t, i) => [t, ids.slice(at, (at += sizes[i]))]));
}
