// Where each MyAnimeList entry of a series sits in IMDb's seasons.

const SLACK = 2; // IMDb and MyAnimeList may differ by a recap or two and still mean the same season

/**
 * `entries`: [{ mal_id, season }], the season as the link list has it. `counts`: MAL id -> episodes. `open`: ids still airing.
 * `rows`: IMDb's episodes [{ season, episode }]. Returns [{ mal_id, season, from, to, through }] in watching order: the entry's
 * first episode is number from + 1 of that season, its last is `to` (null: the rest of the season), and `through` is the last
 * season it runs on into (its own, for nearly all). Season 0: not in IMDb's seasons.
 *
 * Parts of one season follow each other, except where that does not fit IMDb and one of these does:
 * - IMDb has a season for each part (Fate/Zero): they are laid over its seasons one after another;
 * - one entry is the whole season, and the others are something else linked to it (an OVA, another series);
 * - one long entry is several IMDb seasons (Bleach).
 */
export function placeEntries(entries, counts, rows, open = new Set()) {
  const size = new Map();
  for (const r of rows) if (r.season > 0) size.set(r.season, Math.max(size.get(r.season) ?? 0, r.episode));
  const inOrder = entries.filter((e) => e.season > 0).sort((a, b) => a.season - b.season || a.mal_id - b.mal_id);
  const lay = (step) => {
    const used = new Map();
    let at = 0;
    return inOrder.map((e) => {
      const n = counts.get(e.mal_id) ?? 0;
      at = step ? Math.max(at, e.season) : e.season;
      // No room for (most of) it in this season, and IMDb has another.
      while (step && used.get(at) && size.has(at + 1) && ((size.get(at) ?? 0) <= used.get(at) || (size.get(at) ?? 0) - used.get(at) < n / 2)) at += 1;
      const from = used.get(at) ?? 0;
      used.set(at, from + n);
      return { mal_id: e.mal_id, season: at, from, n };
    });
  };
  const fits = (laid, season) => {
    const last = laid.findLast((e) => e.season === season);
    const have = size.get(season);
    if (!last || !have) return true; // nothing to compare with
    if (!last.n || open.has(last.mal_id)) return !last.from || last.from < have;
    return Math.abs(have - last.from - last.n) <= SLACK;
  };
  const seasonsOf = (laid) => [...new Set(laid.map((e) => e.season))];
  const misfits = (laid) => seasonsOf(laid).filter((s) => !fits(laid, s)).length;

  let laid = lay(false);
  const other = lay(true);
  const touched = other.flatMap((e, i) => (e.season === laid[i].season ? [] : [e.season, laid[i].season]));
  if (touched.length && touched.every((s) => fits(other, s)) && misfits(other) < misfits(laid)) laid = other;

  for (const season of seasonsOf(laid)) {
    const parts = laid.filter((e) => e.season === season);
    const have = size.get(season);
    if (!have || fits(laid, season)) continue;
    if (parts.length > 1 && parts.reduce((sum, e) => sum + e.n, 0) > have) {
      const whole = parts.find((e) => e.n === have) ?? parts.find((e) => Math.abs(e.n - have) <= SLACK);
      if (whole) for (const e of parts) Object.assign(e, { from: 0 }, e !== whole && { season: 0 });
    } else if (parts.length === 1 && parts[0].n > have) {
      let sum = have;
      let through = season;
      while (sum < parts[0].n - SLACK && size.has(through + 1) && !laid.some((e) => e.season === through + 1)) { through += 1; sum += size.get(through); }
      if (through > season && Math.abs(sum - parts[0].n) <= Math.max(SLACK, parts[0].n * 0.02)) parts[0].through = through;
    }
  }
  return laid.map((e, i) => ({
    mal_id: e.mal_id, season: e.season, from: e.from, through: e.through ?? e.season,
    to: laid.slice(i + 1).some((o) => o.season === e.season) ? e.from + e.n : null,
  }));
}

/**
 * Entries linked to the series without a season (`ids`), placed the same way. A single one, with no `numbered` entries beside
 * it, is the whole series (season null). Otherwise each takes the seasons its episodes fill (Fairy Tail's three entries),
 * up to the first season another entry has (Inuyasha before The Final Act).
 */
export function placeWhole(ids, counts, rows, numbered = []) {
  if (ids.length === 1 && !numbered.length) return [{ mal_id: ids[0], season: null, from: 0, to: null, through: null }];
  const stop = Math.min(...numbered.filter((e) => e.season > 0).map((e) => e.season), Infinity);
  const held = new Map(); // IMDb season -> how many episodes it has
  for (const r of rows) if (r.season > 0 && r.season < stop && r.episode > 0) held.set(r.season, (held.get(r.season) ?? 0) + 1);
  const free = [...held].sort((a, b) => a[0] - b[0]);
  return [...ids].sort((a, b) => a - b).map((mal_id) => {
    if (!free.length) return { mal_id, season: 0, from: 0, to: null, through: 0 };
    const n = counts.get(mal_id) || Infinity;
    const [season, first] = free.shift();
    let through = season;
    for (let sum = first; free.length && sum < n - SLACK;) { const [next, more] = free.shift(); through = next; sum += more; }
    return { mal_id, season, from: 0, to: null, through };
  });
}

/** The IMDb [season, episode] of episode `n` of a placed entry, or null where it has none. */
export function locate(e, n, rows) {
  if (!e.season || (e.to !== null && e.from + n > e.to)) return null;
  if (e.through === e.season) return [e.season, e.from + n];
  const r = rows.filter((x) => x.season >= e.season && x.season <= e.through && x.episode > 0)[n - 1]; // in order
  return r ? [r.season, r.episode] : null;
}
