// Anime Wrapped: a recap computed only from what is stored. Dates come from two places and nothing else:
//   • item.addedAt  – when a show was added to the list (set from the moment that was introduced)
//   • list.activity – each move into a tier or back to Unranked (recorded from the moment that was introduced)
// There are no watch dates, completion dates, hours watched or earlier rankings, so none are reported.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const top = (map, n) => [...map].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || String(a.label).localeCompare(String(b.label))).slice(0, n);
const bump = (m, k, by = 1) => m.set(k, (m.get(k) || 0) + by);
const dayKey = (t) => new Date(t).toISOString().slice(0, 10);

export const yearRange = (year) => ({ from: Date.UTC(year, 0, 1), to: Date.UTC(year + 1, 0, 1) - 1 });
export const dayRange = (fromStr, toStr) => ({ from: Date.parse(`${fromStr}T00:00:00Z`), to: Date.parse(`${toStr}T23:59:59.999Z`) });

/** The earliest date anything was recorded for this list, or null when nothing was. */
export function trackingStart(list) {
  const times = [
    ...(list.activity || []).map((e) => e.t),
    ...Object.values(list.items).flatMap((i) => [i.addedAt, i.rankedAt].filter(Boolean)),
  ];
  return times.length ? Math.min(...times) : null;
}

export function computeWrapped(list, { from, to }) {
  const inRange = (t) => t >= from && t <= to;
  const added = Object.values(list.items).filter((i) => i.addedAt && inRange(i.addedAt));
  const moves = (list.activity || []).filter((e) => e.k === "r" && inRange(e.t) && list.items[e.id]);
  const rankedIds = new Set(moves.map((e) => e.id));
  const touched = new Map();
  for (const i of added) touched.set(i.id, i);
  for (const id of rankedIds) touched.set(id, list.items[id]);
  const items = [...touched.values()];

  const perMonth = new Map(); // "YYYY-MM" -> { added, ranked }
  const slot = (t) => { const d = new Date(t); const k = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; return perMonth.get(k) || perMonth.set(k, { added: 0, ranked: 0 }).get(k); };
  for (const i of added) slot(i.addedAt).added++;
  for (const e of moves) slot(e.t).ranked++;
  const months = [...perMonth].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => ({ key: k, label: `${MONTHS[+k.slice(5) - 1]} ${k.slice(0, 4)}`, ...v }));

  const tierUse = new Map(), days = new Map(), genres = new Map(), decades = new Map();
  for (const e of moves) { bump(tierUse, e.to || "?"); bump(days, dayKey(e.t)); }
  for (const i of items) {
    for (const g of i.genres || []) bump(genres, g);
    if (i.year) bump(decades, `${Math.floor(i.year / 10) * 10}s`);
  }
  const scored = items.filter((i) => i.score > 0).sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  const busiest = top(days, 1)[0] || null;

  const start = trackingStart(list);
  const undated = Object.values(list.items).filter((i) => !i.addedAt).length;
  const total = Object.keys(list.items).length;
  const cur = list.tiers.filter((t) => t.items.length).sort((a, b) => b.items.length - a.items.length);

  return {
    range: { from, to },
    addedCount: added.length,
    rankedCount: rankedIds.size,
    moveCount: moves.length,
    months,
    tierUse: top(tierUse, 5),
    busiestDay: busiest && { day: busiest.label, count: busiest.count },
    topRated: scored.slice(0, 5),
    scoredCount: scored.length,
    touchedCount: items.length,
    genres: top(genres, 5),
    decades: top(decades, 4).sort((a, b) => a.label.localeCompare(b.label)),
    mostPopulatedNow: cur.length ? { name: cur[0].name, count: cur[0].items.length, tie: cur.filter((t) => t.items.length === cur[0].items.length).length > 1 } : null,
    empty: !items.length,
    coverage: {
      trackingStart: start,
      partial: start === null || start > from, // part of the chosen range predates anything recorded
      undated,
      total,
    },
  };
}
