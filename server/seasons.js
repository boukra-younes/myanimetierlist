// A series as MyAnimeList has it: its entries in order of airing, each with IMDb's episodes for its own (see align.js), and what is
// left of IMDb's list (OVAs, specials, recaps) beside them. No reading here: only sorting out what was read.
import { NUMBERED, alike, align, looksExtra, plain } from './align.js';
import { beyond, numberIn, partIn, titlesOf } from './labels.js';

const SHORT = new Set(['OVA', 'SPECIAL']);
const WHOLE = 6; // episodes that make a season, and not a disc of extras
/** In order of airing. Two of the same year go by the season the link list has, then by id (the later one was added later). */
export const inOrder = (a, b) => (a.year ?? 9999) - (b.year ?? 9999) || (a.hint ?? 0) - (b.hint ?? 0) || a.id - b.id;

/** A special's own name, without the kind of thing it is: "OVA 2: Past & Future" -> "Past & Future". */
const bare = (t) => t.replace(/^(?:ova|oad|sp|special|extra|bonus|recap|digression|episode)(?:\s+(?:episode|story|stage))?(?:\s*#?\d+)?(?:\s*[:\-–—]\s*|$)/i, '').trim();

/** "OVA", "Specials", "2nd Season OVA 3": a title that does not say what the special is about. */
const nameless = (show, bases) => titlesOf(show).some((t) => /^(?:(?:\d+(?:st|nd|rd|th)?|season|ova|oad|ona|specials?|sp|episode|extras?|bonus|tv|bd|dvd|blu ray|part|ii+|iv|v)\s*)*$/.test(plain(beyond(t, bases))));

/** Pairs episodes with the specials they are named after, where the names are at least `least` alike, the best pair first: Map of row -> show. */
function byName(rows, sides, bases, least) {
  const known = bases.map(plain);
  const shows = sides.map((show) => ({ show, titles: titlesOf(show).map((t) => { const own = bare(beyond(t, bases)); return { own, words: plain(own), whole: ` ${plain(t)} ` }; }) }));
  const pairs = [];
  for (const row of rows) {
    if (!row.title || NUMBERED.test(row.title)) continue;
    const theirs = bare(row.title);
    const words = plain(theirs);
    if (words.length < 4 || known.some((k) => k.includes(words))) continue;
    for (const { show, titles } of shows) {
      const score = Math.max(0, ...titles.map((t) => {
        if (t.own && t.words === words) return 1;
        // The whole name inside a longer one: "In the Passing Rain, or, How Can a Girl …".
        const inside = words.length >= 10 && words.includes(' ') && t.whole.includes(` ${words} `) ? 0.95 : 0;
        return Math.max(t.own ? alike(t.own, theirs) : 0, inside);
      }));
      if (score >= least) pairs.push({ row, show, score });
    }
  }
  pairs.sort((x, y) => y.score - x.score);
  const found = new Map();
  const room = new Map(sides.map((s) => [s, s.n]));
  for (const { row, show } of pairs) if (!found.has(row) && room.get(show) > 0) { found.set(row, show); room.set(show, room.get(show) - 1); }
  return found;
}

/** Rows that follow each other in one of IMDb's seasons, together. An episode 0 stands alone. */
function runsOf(rows) {
  const runs = [];
  for (const r of rows) {
    const last = runs.at(-1)?.at(-1);
    if (last && last.season === r.season && r.episode === last.episode + 1 && last.episode !== 0) runs.at(-1).push(r); else runs.push([r]);
  }
  // What is only announced has no rating yet.
  return runs.map((run) => run.slice(0, run.findLastIndex((r) => r.rating != null) + 1)).filter((run) => run.length);
}

/**
 * Seasons nobody linked, laid into the runs that are left: [{ show, run }]. A run is filled exactly by one of them, or by up to three
 * in order of airing; the one with the season's number in its title goes first. That one may also fill only the start of it.
 */
function fillRuns(runs, shows, bases) {
  const free = [...shows];
  const found = [];
  for (const run of runs) {
    const fits = [];
    for (let i = 0; i < free.length; i++) {
      let sum = 0;
      for (let k = i; k < Math.min(free.length, i + 3); k++) {
        sum += free[k].n;
        if (sum === run.length) fits.push(free.slice(i, k + 1));
        if (sum >= run.length) break;
      }
    }
    const number = (list) => { const n = numberIn(list[0].title, bases); return n === run[0].season ? 0 : n ? 2 : 1; };
    const [best] = fits.filter((list) => run.length > 3 && number(list) < 2).sort((a, b) => number(a) - number(b) || a.length - b.length);
    const start = best ?? free.filter((s) => numberIn(s.title, bases) === run[0].season && s.n < run.length).slice(0, 1);
    let from = 0;
    for (const show of start) { found.push({ show, run: run.slice(from, from + show.n) }); from += show.n; free.splice(free.indexOf(show), 1); }
  }
  return found;
}

/**
 * `shows`: what is known of the entries: [{ id, title, altTitles, format, year, n: episodes (null: not known), open: still airing,
 * hint: the season the link list has (null: none, 0: a special), part: it is one of the series' seasons, near: related ids,
 * names: Map of episode number -> title }]. Those that are not `part` only get what is left over, where it is theirs.
 * Returns { seasons: [{ show or null (only on IMDb), rows: [row or null for each episode] or null (not in this IMDb series) }],
 * extras: [{ show or null, rows }] }, both in the order IMDb has them.
 */
export function arrange(shows, rows, seriesTitle) {
  const all = [...shows].sort(inOrder);
  const parts = all.filter((s) => s.part);
  const others = all.filter((s) => !s.part && s.n);
  const bases = parts.flatMap(titlesOf).sort((a, b) => a.length - b.length);
  // A special or two, not a season.
  const sides = others.filter((s) => SHORT.has(s.format) || s.n < 4 || (s.format === 'ONA' && s.n < 6 && !partIn(s.title) && !numberIn(s.title, bases)) || /\b(?:specials?|extra episodes?|ova|oad)\b/i.test(s.title));
  const own = parts.find((s) => titlesOf(s).some((t) => alike(t, seriesTitle) >= 0.85));
  const line = parts.map((s) => ({ id: s.id, n: s.n, season: s.hint || null, open: !!s.open, short: SHORT.has(s.format), own: s === own, names: s.names }));
  let laid = align(line, rows);
  // An episode too many: it may be a special with a name of its own in the middle of a season (Ghost Stories' 19th).
  const used = new Set([...laid.places.values()].flatMap((m) => [...m.values()].filter(Boolean).map((r) => r.season)));
  if (laid.rest.some((r) => r.rating != null && !looksExtra(r) && used.has(r.season))) {
    const known = byName(rows.filter((r) => r.rating != null && r.season > 0), sides.filter((s) => s.n <= 3), bases, 0.85);
    if (known.size) laid = align(line, rows, new Set(known.keys()));
  }
  const { places, rest } = laid;
  const seasons = parts.map((show) => {
    const at = places.get(show.id);
    return { show, rows: at ? Array.from({ length: show.n ?? Math.max(...at.keys()) }, (_, i) => at.get(i + 1) ?? null) : null };
  });

  const named = byName(rest.filter((r) => r.rating != null), sides, bases, 0.7);
  // Some of a disc's specials bear its names, and there are as many of them as it has: all of them are it.
  for (const run of runsOf(rest)) {
    const show = sides.find((s) => s.n > 1 && s.n === run.length && run.some((r) => named.get(r) === s) && ![...named].some(([r, x]) => x === s && !run.includes(r)));
    if (show) for (const r of run) named.set(r, show);
  }
  const extras = [];
  for (const [row, show] of named) {
    const with_ = extras.find((e) => e.show === show);
    if (with_) with_.rows.push(row); else extras.push({ show, rows: [row] });
  }
  const left = runsOf(rest.filter((r) => !named.has(r)));
  const filled = fillRuns(left, others.filter((s) => !sides.includes(s)), bases);
  for (const { show, run } of filled) seasons.push({ show, rows: run });
  const gone = new Set(filled.flatMap((f) => f.run));
  // What is still left: as long as one special that belongs to the season beside it, and to no other.
  const inSeason = new Map(); // IMDb season -> ids of the entries in it
  for (const s of seasons) for (const r of s.rows ?? []) if (r) { if (!inSeason.has(r.season)) inSeason.set(r.season, new Set()); inSeason.get(r.season).add(s.show.id); }
  const airing = new Set(seasons.filter((s) => s.show?.open && s.rows).map((s) => s.rows.findLast(Boolean)).map((r) => `${r.season}:${r.episode + 1}`));
  const free = new Set(sides.filter((s) => !extras.some((e) => e.show === s)));
  for (const run of runsOf(left.flat().filter((r) => !gone.has(r)))) {
    if (airing.has(`${run[0].season}:${run[0].episode}`)) continue; // the next episodes of a season on air, rated by someone already
    const beside = [...(inSeason.get(run[0].season) ?? [])];
    const fit = [...free].filter((s) => s.n === run.length && (beside.length ? beside.some((id) => s.near?.has(id)) : s.n > 1) && (s.n > 1 || nameless(s, bases) || NUMBERED.test(run[0].title ?? '')));
    if (fit.length === 1) { free.delete(fit[0]); extras.push({ show: fit[0], rows: run }); }
    // A whole season of episodes MyAnimeList has no entry for, or only as films.
    else if (run.length >= WHOLE && !run.some(looksExtra)) seasons.push({ show: null, rows: run });
    else if (run.some((r) => r.title && !NUMBERED.test(r.title))) extras.push({ show: null, rows: run }); // one without a name says nothing
  }
  const at = (e) => { const r = e.rows?.find(Boolean); return r ? r.season * 10000 + r.episode : null; };
  // As IMDb has them; one it does not have goes where it aired.
  const list = seasons.filter((s) => s.rows).sort((a, b) => at(a) - at(b));
  for (const s of seasons.filter((x) => !x.rows)) {
    const before = list.findLastIndex((x) => x.show && inOrder(x.show, s.show) < 0);
    list.splice(before + 1, 0, s);
  }
  return { seasons: list, extras: extras.sort((a, b) => at(a) - at(b)) };
}
