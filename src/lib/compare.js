// Two people's lists side by side. `mine` and `theirs` are arrays of { id, title, status, score, img }; a score of 0 is none.
export const MIN_PAIRS = 5;
const watched = (i) => i.status !== 'plan_to_watch';
const LOVE = 8;

/** How two lists compare: shared shows, how closely their scores agree, and what each could show the other. */
export function compareLists(mine, theirs, mineAlso = new Set()) {
  const theirById = new Map(theirs.map((i) => [i.id, i]));
  const myById = new Map(mine.map((i) => [i.id, i]));
  const both = mine.filter((i) => watched(i) && theirById.has(i.id) && watched(theirById.get(i.id)));
  const pairs = both.filter((i) => i.score > 0 && theirById.get(i.id).score > 0).map((i) => ({ item: i, mine: i.score, theirs: theirById.get(i.id).score }));
  const mad = pairs.length ? pairs.reduce((n, p) => n + Math.abs(p.mine - p.theirs), 0) / pairs.length : null;
  const byTitle = (a, b) => a.item.title.localeCompare(b.item.title);
  const known = (id) => myById.has(id) || mineAlso.has(id);
  return {
    shared: both.length,
    pairs: pairs.length,
    // 100 when every shared score is the same, 0 when they are as far apart as scores can be.
    match: pairs.length >= MIN_PAIRS ? Math.round(100 * (1 - mad / 9)) : null,
    bothLove: pairs.filter((p) => p.mine >= LOVE && p.theirs >= LOVE).sort((a, b) => b.mine + b.theirs - a.mine - a.theirs || byTitle(a, b)).slice(0, 8),
    apart: pairs.filter((p) => Math.abs(p.mine - p.theirs) >= 3).sort((a, b) => Math.abs(b.mine - b.theirs) - Math.abs(a.mine - a.theirs) || byTitle(a, b)).slice(0, 6),
    // What one loved and the other has not met at all (not even saved for later).
    forMe: theirs.filter((i) => watched(i) && i.score >= LOVE && !known(i.id)).sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, 8),
    forThem: mine.filter((i) => watched(i) && i.score >= LOVE && !theirById.has(i.id)).sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, 8),
    mineCount: mine.filter(watched).length,
    theirCount: theirs.filter(watched).length,
  };
}

export const matchWords = (match) => (match === null ? '' : match >= 85 ? 'Very close taste' : match >= 70 ? 'Similar taste' : match >= 55 ? 'Some overlap' : 'Quite different tastes');
