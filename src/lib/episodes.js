// IMDb episode ratings: seasons, and which episodes the person has already seen (for hiding spoilers).

/** Rows [season, episode, rating, votes, title, imdb] -> [{ season, episodes: [{ n, rating, votes, title, imdb }] }]. */
export function bySeason(rows) {
  const seasons = new Map();
  for (const [season, n, rating, votes, title, imdb] of rows) {
    if (!seasons.has(season)) seasons.set(season, []);
    seasons.get(season).push({ season, n, rating, votes, title, imdb });
  }
  return [...seasons].sort((a, b) => a[0] - b[0]).map(([season, episodes]) => ({ season, episodes: episodes.sort((a, b) => a.n - b.n) }));
}

/**
 * seen(season, n) from one entry that covers episodes from + 1 to `to` (null: the rest) of `season` (null: the whole series),
 * or everything from there `through` a later season.
 */
function seenBy(seasons, item, season, from = 0, to = null, through = season) {
  if (!item || !item.status || item.status === 'plan_to_watch' || season === 0) return () => false; // season 0: specials and films
  const started = ['watching', 'on_hold', 'dropped'].includes(item.status);
  const progress = item.progress ?? 0;
  if (season == null || through > season) {
    const first = season ?? 0;
    const end = season == null ? Infinity : through;
    if (!started) return (s) => s <= end;
    const seen = new Set(seasons.filter((x) => x.season >= first && x.season <= end).flatMap((x) => x.episodes.map((e) => `${e.season}:${e.n}`)).slice(0, progress));
    return (s, n) => s < first || seen.has(`${s}:${n}`);
  }
  const last = started ? Math.min(from + progress, to ?? Infinity) : to ?? Infinity;
  return (s, n) => s < season || (s === season && n <= last);
}

/**
 * seen(season, n) for the person's own entry, `season` being where it sits in IMDb's seasons. Finished entries count everything
 * up to their last episode; started ones count up to the episode they are at. `parts` ([MAL id, season, episodes before it,
 * its last episode, the last season it runs on into]) says where an entry starts when a season is in parts, and with the person's `items` the other entries
 * of the series on their list count too.
 */
export function seenTest(seasons, item, season, parts = [], items = {}) {
  const at = new Map(parts.map(([id, ...place]) => [String(id), place]));
  const place = at.get(String(item?.id));
  const tests = [seenBy(seasons, item, season, place?.[1], place?.[2], place?.[3])];
  for (const [id, p] of at) if (items[id] && id !== String(item?.id)) tests.push(seenBy(seasons, items[id], ...p));
  return (s, n) => tests.some((t) => t(s, n));
}

/** The last episode seen, to mark "you are here", while a show is still being watched. */
export function hereOf(seasons, item, seen) {
  if (!item || !['watching', 'on_hold'].includes(item.status)) return null;
  let last = null;
  for (const s of seasons) for (const e of s.episodes) if (seen(e.season, e.n)) last = e;
  return last;
}
