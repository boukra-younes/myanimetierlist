// What a public share page is allowed to see. This is an allow-list: anything not copied here stays private.

export const PUBLIC_ID_RE = /^[A-Za-z0-9_-]{22}$/;
export const SHARE_OPTIONS = ["showTitles", "showScores", "showCreator", "showUnranked", "listed"];
export const DEFAULT_SHARE_OPTIONS = { showTitles: true, showScores: false, showCreator: true, showUnranked: false, listed: false };

export function publicView(list, ownerName, share) {
  const card = (id) => {
    const it = list.items[id];
    if (!it) return null;
    const out = { id }; // the MAL anime id (public knowledge), used to compare lists
    if (it.img) out.img = it.img;
    // a show without artwork would be an empty box, so it keeps its name even with titles hidden
    if (share.showTitles || !it.img) out.title = it.title;
    if (share.showScores && it.score > 0) out.score = it.score;
    return out;
  };
  const cards = (ids) => ids.map(card).filter(Boolean);
  return {
    title: list.title,
    description: list.description,
    creator: share.showCreator ? ownerName || null : null,
    showTitles: !!share.showTitles,
    background: list.settings?.bg || "",
    tiers: list.tiers.map((t) => ({ name: t.name, color: t.color, items: cards(t.items) })),
    unranked: share.showUnranked ? cards(list.pool) : [],
  };
}
