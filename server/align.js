// Which of IMDb's episodes are which of MyAnimeList's.
//
// MyAnimeList has an entry for every season, or part of one, each counting from episode 1. IMDb cuts a series up its own way: two
// entries in one season (Demon Slayer's Mugen Train and Entertainment District), one entry in sixteen (Bleach), a recap or an OVA
// among the episodes, a number it misses. What the two agree on is the order things aired in. So the two lists are laid along each
// other, the way two versions of a text are compared: every episode is paired with the next row, and leaving out a row, an episode,
// a whole season or a whole entry each has a price. The cheapest way through is the answer.

const EXTRA = /^(?:ova|oad|sp|special|extra|bonus|recap|preview|digression|intermission)(?:\s+(?:episode|story|stage|disc|program))?(?:[\s_]*#?\d+)?\s*(?:$|[:(\-–—])|\b(?:OVA|OAD)\b|\((?:recap|special|extra)\)|\b(?:recap|special|extra|bonus) episode\b|\bpicture drama\b/i;
/** An episode 0, an OVA, a recap: on IMDb often listed with a season, on MyAnimeList not part of it. */
export const looksExtra = (r) => r.episode === 0 || EXTRA.test(r.title ?? '');
/** "Episode #1.5", "Episode 12": no name at all. */
export const NUMBERED = /^(?:episode|ep\.?)\s*#?\d/i;

/** A name to compare: no accents, signs or capitals, and one spelling for the long vowels of romaji (kougyou, kôgyô, kogyo). */
export const plain = (t) => (t ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/['’‘`]/g, '')
  .replace(/[^a-z0-9]+/g, ' ').replace(/ou/g, 'o').replace(/([aeiou])\1+/g, '$1').trim();
const pairs = new Map(); // text -> its letter pairs, as the same names are compared many times
function pairsOf(t) {
  let set = pairs.get(t);
  if (!set) {
    const s = ` ${plain(t).replace(/\b(?:the|a|an) /g, '')} `;
    set = new Set();
    for (let i = 0; i < s.length - 1; i++) set.add(s.slice(i, i + 2));
    if (pairs.size > 20000) pairs.clear();
    pairs.set(t, set);
  }
  return set;
}
/** How alike two names are, from 0 to 1. */
export function alike(a, b) {
  if (!a || !b) return 0;
  const x = pairsOf(a), y = pairsOf(b);
  if (x.size < 3 || y.size < 3) return plain(a) && plain(a) === plain(b) ? 1 : 0;
  let same = 0;
  for (const p of x) if (y.has(p)) same++;
  return (2 * same) / (x.size + y.size);
}

/**
 * IMDb's rows [{ season, episode, … }] as one running list: [{ season, number, row, first }]. A number it misses is a cell without
 * a row; `first` marks where a season starts. Some seasons go on counting where the last one ended (Fairy Tail's second starts at 49).
 */
export function cellsOf(rows) {
  const seasons = new Map();
  for (const r of rows) {
    if (!(r.season > 0)) continue;
    if (!seasons.has(r.season)) seasons.set(r.season, new Map());
    seasons.get(r.season).set(r.episode, r);
  }
  const cells = [];
  let before = 0;
  for (const [season, byNumber] of [...seasons].sort((a, b) => a[0] - b[0])) {
    const numbers = [...byNumber.keys()].sort((a, b) => a - b);
    const start = numbers[0];
    let at = 1;
    if (start <= 1) at = start;
    else if (before && start > before && start <= before + 3) at = before + 1;
    else if (start > 30 && numbers.length < start) at = start;
    const from = cells.length;
    for (const n of numbers) {
      if (n - at <= 30) for (; at < n; at++) cells.push({ season, number: at, row: null, first: false });
      cells.push({ season, number: n, row: byNumber.get(n), first: false });
      at = n + 1;
    }
    cells[from].first = true;
    before = numbers.at(-1);
  }
  return cells;
}

/** For each episode name, the cells with (nearly) the same title. Names that share no word are not compared: it saves nearly all the work. */
function sameNames(eps, cells) {
  const words = new Map();
  cells.forEach((c, j) => {
    if (!c.row?.title || NUMBERED.test(c.row.title)) return;
    for (const w of new Set(plain(c.row.title).split(' '))) if (w.length > 2) { if (!words.has(w)) words.set(w, []); words.get(w).push(j); }
  });
  return eps.map((ep) => {
    if (!ep.name || NUMBERED.test(ep.name)) return null;
    const near = new Set();
    for (const w of new Set(plain(ep.name).split(' '))) { const at = words.get(w); if (at && at.length < 200) for (const j of at) near.add(j); }
    const same = [...near].filter((j) => alike(ep.name, cells[j].row.title) >= 0.7);
    return same.length ? new Set(same) : null;
  });
}

const FAR = 1e6;
const LONG = 60; // an entry with more episodes than this runs over several IMDb seasons as a matter of course

/** The year each cell aired in, as far as IMDb says: a row without one goes by the rows beside it in its season. */
function yearsOf(cells) {
  const years = cells.map((c) => c.row?.year ?? null);
  for (let j = 1; j < cells.length; j++) if (years[j] === null && !cells[j].first) years[j] = years[j - 1];
  for (let j = cells.length - 2; j >= 0; j--) if (years[j] === null && !cells[j + 1].first) years[j] = years[j + 1];
  return years;
}
const EARLY = 12; // the episodes that tell when a show started; the later ones of an entry may follow years after
/** How many years a row of `year` is away from when episode `k` of an entry can have aired. OVAs come out slowly. */
function yearsOff(e, k, year) {
  if (!e.year || year === null) return 0;
  return Math.max(0, e.year - 1 - year, k > EARLY ? 0 : year - (e.year + 1 + (e.slow ? Math.floor(k / 1.5) : 0)));
}

/** One way through, for these entries: [Map of episode number -> cell index] in their order. */
function lay(entries, cells, special) {
  const M = cells.length;
  const eps = [];
  entries.forEach((e, x) => { const n = e.n ?? M; for (let k = 1; k <= n; k++) eps.push({ x, k, e, name: e.names?.get(k) }); });
  const N = eps.length;
  const same = sameNames(eps, cells);
  const years = yearsOf(cells);
  const after = years.map((y, j) => j > 0 && y !== null && years[j - 1] !== null && y - years[j - 1] > 1);
  const hinted = new Set(entries.map((e) => e.season));
  // The season the link list has: surer when it has just the episodes of the entry.
  const counts = new Map();
  for (const c of cells) if (c.row && !special(c.row)) counts.set(c.season, (counts.get(c.season) ?? 0) + 1);
  const astray = entries.map((e) => (e.season && counts.get(e.season) === e.n ? 4 : 1));

  const mostlyRated = ratedSeasons(cells.map((c) => c.row).filter(Boolean));

  // Leaving out rows. A gap costs more to open than to go on: a disc of OVAs, or an entry nobody linked, is one difference, not six.
  const extra = cells.map((c) => !!c.row && special(c.row));
  const unrated = cells.map((c) => c.row?.rating == null);
  const open = cells.map((c, j) => (!c.row ? 0.05 : extra[j] ? 0.2 : unrated[j] ? 0.4 : 1));
  const more = cells.map((c, j) => (!c.row ? 0.02 : extra[j] || unrated[j] ? 0.05 : 0.2));
  // One row without a rating in the middle of others says something. Where most have none, it is as good as any.
  const bare = cells.map((c, j) => !!c.row && !extra[j] && unrated[j] && !mostlyRated.has(c.season));
  // A whole season at once: at its last cell, where it began and what that costs.
  const seasonFrom = new Array(M + 1).fill(-1), seasonOff = new Array(M + 1).fill(0);
  const opens = new Array(M).fill(false), closes = new Array(M).fill(false); // a season's first and last real episode
  for (let j = 0; j < M;) {
    let k = j, sum = 0;
    while (k < M && (k === j || !cells[k].first)) sum += more[k++];
    let a = j, b = k - 1;
    while (a < k - 1 && extra[a]) a++;
    while (b > j && (extra[b] || unrated[b])) b--;
    opens[j] = opens[a] = closes[b] = closes[k - 1] = true;
    seasonFrom[k] = j;
    seasonOff[k] = unrated.slice(j, k).every(Boolean) ? 0.15 : 0.5 + sum;
    j = k;
  }
  // The same for a whole entry. The one the series is named after is in it.
  const entryFrom = new Array(N + 1).fill(-1), entryOff = new Array(N + 1).fill(0);
  for (let i = 0; i < N;) {
    const { x, e } = eps[i];
    let k = i;
    while (k < N && eps[k].x === x) k++;
    entryFrom[k] = i;
    // All else equal, the later one is the one that is not there.
    entryOff[k] = ((e.open ? 0.3 : 1.2 + 0.2 * (k - i)) + (e.own ? 4 : 0)) * (e.spare ? 0.75 : 1) + 0.02 * (1 - i / N);
    i = k;
  }

  // cost[layer]: 0 the last episode and row belong together, 1 the last row was left out, 2 the last episode was.
  const W = M + 1, size = (N + 1) * W;
  const cost = [0, 1, 2].map(() => new Float32Array(size).fill(1e9));
  const from = [0, 1, 2].map(() => new Uint8Array(size)); // the layer before; + 4: a whole season or entry at once
  cost[0][0] = 0;
  const best = (at) => { let l = 0; if (cost[1][at] < cost[l][at] - 1e-4) l = 1; if (cost[2][at] < cost[l][at] - 1e-4) l = 2; return l; };
  for (let i = 0; i <= N; i++) {
    const ep = eps[i - 1];
    const e = ep?.e;
    const first = ep?.k === 1;
    const last = i === N || eps[i]?.k === 1;
    const inside = i > 0 && !last; // between two episodes of one entry
    const long = !!e && (!e.n || e.n > LONG);
    // An entry without its first episodes is far less likely than one without its last. A gap never runs on into the next entry.
    const lose = !e ? 0 : first ? 2.5 : e.open ? 0.05 : 1.5;
    const loseMore = !e ? 0 : first ? FAR : e.open ? 0.01 : 0.3;
    const short = !!e?.short;
    for (let j = 0; j <= M; j++) {
      if (!i && !j) continue;
      const at = i * W + j;
      // An entry running on into IMDb's next season: long ones do, but not into another entry's.
      const cross = long && !hinted.has(cells[j - 1]?.season) ? 0.03 : 1;
      if (i && j) {
        const c = cells[j - 1], before = at - W - 1;
        let l = best(before);
        let p = !c.row ? 0.2 : extra[j - 1] && !short ? 0.45 : 0;
        if (e.open && !first && l === 2) { // of a season on air the last episodes are missing, none between two others
          const other = cost[1][before] < cost[0][before] - 1e-4 ? 1 : 0;
          if (cost[other][before] < cost[2][before] + 1.2) l = other; else p += 1.2;
        } else if (l === 2 && !first && !c.first && cells[j - 2]?.row && !same[i - 1]?.has(j - 1)) p += 0.15; // no number is missing there: the last episodes are, more likely
        if (first) {
          if (opens[j - 1]) p -= 0.3;
          else if (i > 1 && (l === 0 || !cells[j - 2].row)) p += 0.1; // right after the entry before it, or after a number IMDb misses
          else p += after[j - 1] ? 0.3 : 2; // where years have passed, or from somewhere inside a season
          if (long && e.season && e.season !== c.season) p += 1;
          if (e.year && years[j - 1] !== null && years[j - 1] !== e.year) p += 0.1;
        } else if (c.first) p += cross;
        if (!long && e.season && e.season !== c.season) p += astray[ep.x] / e.n; // not the season the link list has
        if (last && closes[j - 1] && !e.open) p -= 0.1;
        if (same[i - 1]?.has(j - 1)) p -= 0.5;
        if (ep.k <= EARLY) p += Math.min(2, 0.5 * yearsOff(e, ep.k, years[j - 1])) / Math.min(e.n || EARLY, EARLY); // IMDb's dates are sometimes those of a dub
        cost[0][at] = cost[l][before] + p;
        from[0][at] = l;
      }
      if (j) {
        const before = at - 1, c = cells[j - 1];
        const l = c.first ? best(before) : cost[0][before] <= cost[2][before] ? 0 : 2;
        const plainly = inside && bare[j - 1];
        const opening = (plainly ? 1 : open[j - 1]) + (inside ? 0.15 + (c.first ? cross : 0) : 0);
        let v = cost[l][before] + opening, how = l;
        // A recap and then other episodes: two things that are missing.
        const turn = extra[j - 2] !== extra[j - 1];
        const on = cost[1][before] + (c.first ? FAR : inside ? (turn ? opening : more[j - 1] === 0.2 || plainly ? 0.35 : more[j - 1]) : more[j - 1] + (turn && !extra[j - 1] ? 0.3 : 0));
        if (on < v - 1e-4) { v = on; how = 1; }
        if (seasonFrom[j] >= 0) {
          const start = i * W + seasonFrom[j], k = best(start);
          const w = cost[k][start] + seasonOff[j] + (inside ? cross : 0) + 0.2 * (1 - i / N); // all else equal, the later season is the one left out
          if (w < v - 1e-4) { v = w; how = 4 + k; }
        }
        cost[1][at] = v;
        from[1][at] = how;
      }
      if (i) {
        const before = at - W;
        const l = first ? best(before) : cost[0][before] <= cost[1][before] ? 0 : 1;
        let v = cost[l][before] + lose, how = l;
        const on = cost[2][before] + loseMore;
        if (on < v - 1e-4) { v = on; how = 2; }
        if (entryFrom[i] >= 0) {
          const start = entryFrom[i] * W + j, k = best(start);
          const w = cost[k][start] + entryOff[i];
          if (w < v - 1e-4) { v = w; how = 4 + k; }
          const both = from[2][start] >= 4 ? cost[2][start] + entryOff[i] - 0.8 : 1e9; // sequels with a title of their own come together
          if (both < v - 1e-4) { v = both; how = 6; }
        }
        cost[2][at] = v;
        from[2][at] = how;
      }
    }
  }

  const got = entries.map(() => new Map());
  let i = N, j = M, l = best(N * W + M);
  while (i || j) {
    const how = from[l][i * W + j];
    if (l === 0) { got[eps[i - 1].x].set(eps[i - 1].k, j - 1); i--; j--; }
    else if (l === 1) j = how >= 4 ? seasonFrom[j] : j - 1;
    else i = how >= 4 ? entryFrom[i] : i - 1;
    l = how & 3;
  }
  return got;
}

/** The seasons of these rows that have a rating for (nearly) all of their episodes. */
function ratedSeasons(rows) {
  const count = new Map();
  for (const r of rows) { if (!count.has(r.season)) count.set(r.season, [0, 0]); const c = count.get(r.season); c[0]++; if (r.rating != null) c[1]++; }
  return new Set([...count].filter(([, [all, rated]]) => rated >= all * 0.75).map(([season]) => season));
}
/** Rows without a rating where just as many have one as the entries have episodes: those are listed twice, or were never shown. */
function oddOnes(entries, cells) {
  const real = cells.map((c) => c.row).filter((r) => r && !looksExtra(r));
  const mostly = ratedSeasons(real);
  const odd = new Set();
  const check = (list, those) => {
    const bare = list.filter((r) => r.rating == null);
    if (!bare.length || !those.length || those.some((e) => e.open || !e.n) || bare.some((r) => !mostly.has(r.season))) return;
    if (list.length - bare.length === those.reduce((n, e) => n + e.n, 0)) for (const r of bare) odd.add(r);
  };
  // Or where the episodes beside them have many votes each.
  for (const season of mostly) {
    const list = real.filter((r) => r.season === season);
    const votes = list.filter((r) => r.rating != null).map((r) => r.votes ?? 0).sort((a, b) => a - b);
    if (votes[votes.length >> 2] >= 9) for (const r of list.slice(0, list.findLastIndex((r) => r.rating != null))) if (r.rating == null) odd.add(r);
  }
  check(real, entries);
  for (const e of entries) check(real, [e]);
  for (const season of new Set(entries.map((e) => e.season).filter(Boolean))) check(real.filter((r) => r.season === season), entries.filter((e) => e.season === season));
  return odd;
}

/** Too little of an entry to be it: its episodes are somewhere else on IMDb, or nowhere. `full`: it is all of a season there (see whole). */
function weak(e, got, cells, years, full) {
  const there = [...got].filter(([, j]) => cells[j].row).sort((a, b) => a[0] - b[0]);
  const real = there.length;
  if (!real) return true;
  // What aired in other years is another show's, unless its place says otherwise.
  const linked = e.season ? e.season === cells[there[0][1]].season : !e.loose;
  const early = there.filter(([k]) => k <= EARLY);
  const offs = (early.length ? early : there).map(([k, j]) => yearsOff(e, k, years[j]));
  const began = offs[0]; // where it is all of a season, that one counts
  offs.sort((x, y) => x - y);
  const off = offs[offs.length >> 1];
  if (off && !linked && !(full && (!began || off <= (e.loose ? 1 : 2)))) return true;
  if (e.open || !e.n) return false;
  if (real >= e.n * (e.n < 6 ? 0.5 : 0.4)) return false;
  // IMDb has only the start of this season.
  const start = cells[got.get(1)];
  return !(start?.row && (e.own || real >= e.n * 0.2) && start.season === (e.season ?? 1) && start.number <= 1);
}

/** Every episode has its row, and the seasons they are in have no other. */
function whole(e, got, cells, used, special) {
  const at = [...got.values()];
  if (got.size !== e.n || at.some((j) => !cells[j].row)) return false;
  const seasons = new Set(at.map((j) => cells[j].season));
  return cells.every((c, j) => !c.row || !seasons.has(c.season) || used.has(j) || special(c.row));
}

/** Every episode has its row, in one run, and nothing that belongs there is left beside it. */
function exact(e, got, cells, used, special) {
  if (!e.n || got.size !== e.n) return false;
  const at = [...got.values()].sort((a, b) => a - b);
  if (at.at(-1) - at[0] !== e.n - 1 || at.some((j) => !cells[j].row)) return false;
  const fits = (j, season) => !cells[j] || used.has(j) || cells[j].season !== season || !cells[j].row || cells[j].row.rating == null || special(cells[j].row);
  return fits(at[0] - 1, cells[at[0]].season) && fits(at.at(-1) + 1, cells[at.at(-1)].season);
}

/**
 * Lays MyAnimeList's `entries`, in order of airing, along IMDb's `rows` [{ season, episode, title, rating, year, … }].
 * An entry: { id, n: its episodes (null: not known), season: the one the link list has, year: when it started, open: still airing,
 * short: an OVA or special, slow: its episodes came out one by one, own: the series is named after it, loose: no list has it here, only
 * its name, spare: it has its episodes already, somewhere else, names: Map of episode number -> title }.
 * Returns { places: Map id -> Map of episode number -> row or null (a number IMDb misses), rest: the rows in no entry }.
 * An entry that is not in this IMDb series has no place. `extras`: rows known to be a special of their own.
 */
export function align(entries, rows, extras = new Set()) {
  const cells = cellsOf(rows);
  const odd = oddOnes(entries, cells);
  const special = (r) => extras.has(r) || looksExtra(r) || odd.has(r);
  const years = yearsOf(cells);
  const places = new Map();
  if (!cells.length) return { places, rest: [] };
  const run = (list) => {
    let left = list;
    for (;;) {
      if (!left.length) return new Map();
      const got = lay(left, cells, special);
      const used = new Set(got.flatMap((g) => [...g.values()]));
      // The weakest goes, and the others get another chance at what it took.
      const out = left.map((e, x) => ({ e, x, share: [...got[x].values()].filter((j) => cells[j].row).length / (e.n || 1) }))
        .filter(({ e, x }) => weak(e, got[x], cells, years, whole(e, got[x], cells, used, special))).sort((a, b) => a.share - b.share);
      if (!out.length || out.every((o) => !got[o.x].size)) return new Map(left.map((e, x) => [e.id, got[x]]).filter(([, g]) => g.size));
      const worst = out.find((o) => got[o.x].size);
      left = left.filter((e) => e !== worst.e);
    }
  };
  // Where the counts fit, they decide: a list of names may be another edition's. The names tell where a difference is.
  let got = run(entries.map((e) => ({ ...e, names: null })));
  if (entries.some((e) => e.names?.size)) {
    const used = new Set([...got.values()].flatMap((g) => [...g.values()]));
    const doubt = entries.map((e) => (got.has(e.id) && exact(e, got.get(e.id), cells, used, special) ? { ...e, names: null } : e));
    if (doubt.some((e) => e.names?.size)) got = run(doubt);
  }
  const used = new Set();
  for (const [id, g] of got) {
    places.set(id, new Map([...g].sort((a, b) => a[0] - b[0]).map(([k, j]) => { used.add(j); return [k, cells[j].row]; })));
  }
  return { places, rest: cells.filter((c, j) => c.row && !used.has(j)).map((c) => c.row) };
}
