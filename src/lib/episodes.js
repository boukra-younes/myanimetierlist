// Episode ratings: seasons, and which episodes the person has already seen (for hiding spoilers).

/** Rows [season, episode, rating, votes, title, id] -> [{ season, episodes: [{ n, rating, votes, title, imdb }] }]. */
export function bySeason(rows) {
  const seasons = new Map();
  for (const [season, n, rating, votes, title, imdb] of rows) {
    if (!seasons.has(season)) seasons.set(season, []);
    seasons.get(season).push({ season, n, rating, votes, title, imdb });
  }
  return [...seasons].sort((a, b) => a[0] - b[0]).map(([season, episodes]) => ({ season, episodes: episodes.sort((a, b) => a.n - b.n) }));
}

/**
 * seen(season, n) for the person's own entry. `link` is the column of the person's own entry (or null: the whole series).
 * Finished entries count everything up to their season; started ones count up to their episode count.
 */
export function seenTest(seasons, item, linkSeason) {
  if (!item || item.status === 'plan_to_watch') return () => false;
  const started = ['watching', 'on_hold', 'dropped'].includes(item.status);
  if (!started) return linkSeason ? (s) => s <= linkSeason : () => true;
  const progress = item.progress ?? 0;
  if (linkSeason) return (s, n) => s < linkSeason || (s === linkSeason && n <= progress);
  const order = seasons.flatMap((x) => x.episodes.map((e) => `${e.season}:${e.n}`));
  const seen = new Set(order.slice(0, progress));
  return (s, n) => seen.has(`${s}:${n}`);
}

/** The last episode seen, to mark "you are here", while a show is still being watched. */
export function hereOf(seasons, item, seen) {
  if (!item || !['watching', 'on_hold'].includes(item.status)) return null;
  let last = null;
  for (const s of seasons) for (const e of s.episodes) if (seen(e.season, e.n)) last = e;
  return last;
}
