// Pure statistics. Figures are descriptive; observations need enough data.
import { STATUSES } from '../../shared/schema.js';

export const MIN_RANKED = 5;
export const MIN_TIERS = 2;

const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const scoresOf = (items) => items.map((i) => i.score).filter(Boolean);

/** [{key, count}] sorted by count, then name. `pick` may return a value or an array. */
export function countBy(items, pick) {
  const map = new Map();
  for (const item of items) for (const key of [pick(item)].flat()) if (key !== undefined && key !== '') map.set(key, (map.get(key) ?? 0) + 1);
  return [...map].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count || String(a.key).localeCompare(String(b.key)));
}

export const decadeOf = (i) => (i.year ? Math.floor(i.year / 10) * 10 : undefined);

export function collection(items) {
  const scores = scoresOf(items);
  return {
    total: items.length, scored: scores.length, average: avg(scores),
    statuses: STATUSES.map((key) => ({ key, count: items.filter((i) => i.status === key).length })),
    histogram: Array.from({ length: 10 }, (_, i) => ({ key: i + 1, count: scores.filter((s) => s === i + 1).length })),
    genres: countBy(items, (i) => i.genres ?? []),
    formats: countBy(items, (i) => i.format),
    studios: countBy(items, (i) => i.studio),
    decades: countBy(items, decadeOf).sort((a, b) => a.key - b.key),
    years: countBy(items, (i) => i.year),
    withMetadata: items.filter((i) => i.genres?.length || i.year || i.studio).length,
  };
}

/** Each show once across lists, keeping the most complete information. */
export function uniqueItems(lists) {
  const map = new Map();
  for (const list of [...lists].sort((a, b) => a.updatedAt - b.updatedAt)) {
    for (const item of Object.values(list.items)) map.set(item.id, { ...map.get(item.id), ...item, score: item.score || map.get(item.id)?.score || 0 });
  }
  return [...map.values()];
}

export function ranking(list) {
  const tiers = list.tiers.map((t) => {
    const scores = scoresOf(t.items.map((id) => list.items[id]));
    return { id: t.id, name: t.name, color: t.color, count: t.items.length, average: avg(scores), scored: scores.length };
  });
  const ranked = tiers.reduce((n, t) => n + t.count, 0);
  const counts = tiers.map((t) => t.count);
  const named = (value) => tiers.filter((t) => t.count === value).map((t) => t.name);
  return { tiers, ranked, most: ranked ? named(Math.max(...counts)) : [], least: ranked ? named(Math.min(...counts)) : [] };
}

// Share of values below v, counting ties as half: 0..1.
const percentile = (values, v) => (values.filter((x) => x < v).length + values.filter((x) => x === v).length / 2) / values.length;

export function insights(list) {
  const placed = list.tiers.flatMap((t, index) => t.items.map((id) => ({ ...list.items[id], index, tier: t })));
  const n = list.tiers.length;
  if (placed.length < MIN_RANKED || n < MIN_TIERS) return null;

  const scored = placed.filter((i) => i.score);
  let higher = [], lower = [];
  if (scored.length >= MIN_RANKED) {
    const scores = scored.map((i) => i.score);
    const positions = scored.map((i) => -i.index);
    const gaps = scored.map((i) => ({ item: i, tier: i.tier.name, gap: percentile(positions, -i.index) - percentile(scores, i.score) }));
    higher = gaps.filter((g) => g.gap >= 0.3).sort((a, b) => b.gap - a.gap).slice(0, 5);
    lower = gaps.filter((g) => g.gap <= -0.3).sort((a, b) => a.gap - b.gap).slice(0, 5);
  }

  const third = Math.max(1, Math.floor(n / 3));
  const side = (items) => ({ count: items.length, average: avg(scoresOf(items)), genres: countBy(items, (i) => i.genres ?? []).slice(0, 5) });
  const decades = countBy(placed, decadeOf)
    .filter((d) => d.count >= 3)
    .map((d) => ({ ...d, tier: avg(placed.filter((i) => decadeOf(i) === d.key).map((i) => i.index + 1)) }))
    .sort((a, b) => a.key - b.key);

  return { scored: scored.length, higher, lower, third, top: side(placed.filter((i) => i.index < third)), bottom: side(placed.filter((i) => i.index >= n - third)), decades };
}
