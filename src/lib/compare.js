// Comparing two public lists. Tier positions are normalised to 0 (top) .. 1 (bottom), so lists with different
// tier names and counts can be compared.
export const SAME = 0.101; // close enough to call it the same place

function positions(view) {
  const out = new Map();
  const n = view.tiers.length;
  view.tiers.forEach((t, i) => t.items.forEach((c) => out.set(c.id, { ...c, tier: t.name, color: t.color, pos: n > 1 ? i / (n - 1) : 0 })));
  for (const c of view.unranked) if (!out.has(c.id)) out.set(c.id, { ...c, tier: null, pos: null });
  return out;
}

export function compareLists(a, b) {
  const A = positions(a);
  const B = positions(b);
  const shared = [];
  for (const [id, x] of A) {
    const y = B.get(id);
    if (!y) continue;
    const both = x.pos !== null && y.pos !== null;
    shared.push({ id, title: x.title || y.title || `Anime #${id}`, img: x.img || y.img || "", a: x, b: y, diff: both ? Math.abs(x.pos - y.pos) : null });
  }
  const ranked = shared.filter((s) => s.diff !== null);
  const only = (from, other) => [...from.values()].filter((c) => !other.has(c.id));
  return {
    shared,
    ranked: ranked.length,
    agreement: ranked.length ? Math.round((ranked.reduce((n, s) => n + 1 - s.diff, 0) / ranked.length) * 100) : null,
    agree: ranked.filter((s) => s.diff <= SAME),
    disagree: ranked.filter((s) => s.diff > SAME).sort((x, y) => y.diff - x.diff || x.title.localeCompare(y.title)),
    favorites: ranked.filter((s) => s.a.pos <= 0.2 && s.b.pos <= 0.2),
    unrankedShared: shared.filter((s) => s.diff === null),
    onlyA: only(A, B),
    onlyB: only(B, A),
  };
}

/** Accepts a public URL or a bare id. */
export const publicIdFrom = (text) => /(?:^|\/s\/)([A-Za-z0-9_-]{22})\/?(?:[?#].*)?$/.exec(String(text).trim())?.[1] || null;
