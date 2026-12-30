// A series as MyAnimeList has it: its entries in order of airing, each with IMDb's episodes for its own (see align.js), and what is
// left of IMDb's list (OVAs, specials, recaps) beside them. No reading here: only sorting out what was read.
import { NUMBERED, alike, align, looksExtra, plain } from './align.js';
import { beyond, numberIn, partIn, titlesOf } from './labels.js';

const SHORT = new Set(['OVA', 'SPECIAL']);
const WHOLE = 6; // episodes that make a season, and not a disc of extras
/**
 * In order of airing. Two of the same year go by the season the link list has, then by the one in their title (`number`: Map of show ->
 * season), then by id (the later one was added later).
 */
export const inOrder = (a, b, number) => (a.year ?? 9999) - (b.year ?? 9999) || (a.hint ?? 0) - (b.hint ?? 0) || (number ? number.get(a) - number.get(b) : 0) || a.id - b.id;

/** What the seasons of a series are like: { length: of an episode (the middle one of them), only: they are all OVAs, ovas: ids of those that are }. */
export function usual(shows) {
  const all = shows.map((s) => s.duration).filter(Boolean).sort((a, b) => a - b);
  const ovas = shows.filter((s) => s.format === 'OVA').map((s) => Number(s.id));
  return { length: all[all.length >> 1] ?? null, only: ovas.length > 0 && ovas.length === shows.length, ovas };
}
/**
 * A special or two, a recap, or shorts of a few minutes, and not a season? `bases`: the names of the series, and what its seasons are like (see
 * usual). An OVA is one more season where the others are OVAs too, or the one it follows.
 */
export function isSide(s, bases, { length, only, ovas }) {
  const ova = s.format === 'OVA' && (only || (s.next && ovas.some((id) => s.near?.has(id))));
  return s.recap || s.named || (SHORT.has(s.format) && !ova) || s.n < 4 || (s.format === 'ONA' && s.n < 6 && !partIn(s.title) && !numberIn(s.title, bases))
    || /\b(?:specials?|extra episodes?)\b/i.test(s.title) || (!ova && /\b(?:ova|oad)\b/i.test(s.title)) || (!!s.duration && s.duration <= length / 2);
}
/** Where in the list of seasons a show belongs that IMDb does not have there: after what aired before it. */
export const airedAfter = (seasons, show) => seasons.findLastIndex(({ show: x, rows }) => {
  const first = x ?? { year: rows?.find((r) => r?.year)?.year, hint: rows?.find(Boolean)?.season, id: 0 };
  return ((first.year ?? 9999) - (show.year ?? 9999) || (first.hint && show.hint ? first.hint - show.hint : 0) || first.id - show.id) < 0;
}) + 1;

/** A special's own name, without the kind of thing it is: "OVA 2: Past & Future" -> "Past & Future". */
const bare = (t) => t.replace(/^(?:ova|oad|sp|special|extra|bonus|recap|digression|episode)(?:\s+(?:episode|story|stage))?(?:\s*#?\d+)?(?:\s*[:\-–—]\s*|$)/i, '').trim();

/** "OVA", "Specials", "2nd Season OVA 3": a title that does not say what the special is about. */
const nameless = (show, bases) => titlesOf(show).some((t) => /^(?:(?:\d+(?:st|nd|rd|th)?|season|ova|oad|ona|specials?|sp|episode|extras?|bonus|tv|bd|dvd|blu ray|part|ii+|iv|v)\s*)*$/.test(plain(beyond(t, bases))));

/** Pairs episodes with the specials they are named after, where the names are at least `least` alike, the best pair first: Map of row -> show. */
function byName(rows, sides, bases, least) {
  const known = bases.map((t) => plain(t).replace(/ /g, '')); // "konna ni" is also written "konnani"
  const shows = sides.map((show) => ({ show, titles: titlesOf(show).map((t) => { const own = bare(beyond(t, bases)); return { own, words: plain(own), whole: ` ${plain(t)} ` }; }) }));
  const pairs = [];
  for (const row of rows) {
    if (!row.title || NUMBERED.test(row.title)) continue;
    // With the series' name in front, and without it: "Clannad ~ After Story Another World: Kyou Chapter".
    const names = [...new Set([row.title, beyond(row.title, bases)].map(bare))].map((theirs) => ({ theirs, words: plain(theirs) })).filter(({ words }) => {
      const said = words.replace(/ /g, '');
      return words.length >= 4 && !known.some((k) => k.includes(said) || (said.startsWith(k) && /^\d+$/.test(said.slice(k.length)))); // the series' own name, or that and a number, is none
    });
    if (!names.length) continue;
    for (const { show, titles } of shows) {
      const score = Math.max(0, ...titles.flatMap((t) => names.map(({ theirs, words }) => {
        if (t.own && t.words === words) return 1;
        // The whole name inside a longer one: "In the Passing Rain, or, How Can a Girl …".
        const inside = words.length >= 10 && words.includes(' ') && t.whole.includes(` ${words} `) ? 0.95 : 0;
        return Math.max(t.own ? alike(t.own, theirs) : 0, inside);
      })));
      if (score >= least && (score > 0.9 || !show.year || !row.year || Math.abs(row.year - show.year) <= 3)) pairs.push({ row, show, score });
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

/** Did a show start when this row aired, as far as the two years are known? */
const then = (show, row) => !show.year || !row.year || Math.abs(row.year - show.year) < 2;
/**
 * Seasons nobody linked, laid into the runs that are left: [{ show, run }]. A run is filled exactly by one of them, or by up to three
 * in order of airing; the one with the season's number in its title goes first. That one may also fill only the first half of it.
 * `rest`: all the rows that are left, as the last episodes of a run may have no rating yet.
 */
function fillRuns(runs, shows, bases, rest) {
  const free = [...shows];
  const found = [];
  const take = (show, run) => { found.push({ show, run }); free.splice(free.indexOf(show), 1); };
  for (const run of runs) {
    const all = [...run];
    for (let next; (next = rest.find((r) => r.season === all.at(-1).season && r.episode === all.at(-1).episode + 1 && r.rating == null));) all.push(next);
    const full = (n) => n >= run.length && n <= all.length;
    const number = (s) => { const n = numberIn(s.title, bases); return n === run[0].season ? 0 : n ? 2 : 1; };
    const fits = [];
    for (let i = 0; i < free.length; i++) {
      let sum = 0;
      for (let k = i; k < Math.min(free.length, i + 3); k++) {
        if (!then(free[k], run[Math.min(sum, run.length - 1)])) break;
        sum += free[k].n;
        if (full(sum)) fits.push(free.slice(i, k + 1));
        if (sum >= run.length) break;
      }
    }
    const [best] = fits.filter((list) => run.length > 3 && number(list[0]) < 2).sort((a, b) => number(a[0]) - number(b[0]) || a.length - b.length);
    const start = best ?? free.filter((s) => number(s) === 0 && s.n < run.length && s.n * 2 >= run.length && then(s, run[0])).slice(0, 1);
    let from = 0;
    for (const show of start) { take(show, all.slice(from, from + show.n)); from += show.n; }
    if (start.length || run.length < WHOLE) continue;
    // A sequel that IMDb counts a little differently: from the year it began, or an episode or two more or less.
    const since = (s) => { const at = run.findIndex((r) => r.year >= s.year); return s.year && at > 0 && run.length - at === s.n ? at : 0; };
    const near = free.filter((s) => s.next && number(s) < 2 && then(s, run[0]) && (since(s) || Math.abs(s.n - run.length) <= 2));
    if (near.length === 1) { const [show] = near, at = since(show); take(show, Array.from({ length: show.n }, (_, i) => all[at + i] ?? null)); }
  }
  return found;
}

/**
 * `shows`: what is known of the entries: [{ id, title, altTitles, format, year, n: episodes (null: not known), open: still airing,
 * hint: the season the link list has (null: none, 0: a special), part: it is one of the series' seasons, next: it is a sequel or
 * prequel of one, near: related ids, duration: of an episode, names: Map of episode number -> title, recap: it is one }]. Those that are
 * not `part` only get what is left over, where it is theirs, spin-offs (`far`) only a whole season with just their episodes, and what is
 * `named` only episodes with its names.
 * Returns { seasons: [{ show or null (only on IMDb), rows: [row or null for each episode] or null (not in this IMDb series) }],
 * extras: [{ show or null, rows }] }, both in the order IMDb has them.
 */
export function arrange(shows, rows, seriesTitle) {
  const names = shows.filter((s) => s.part).flatMap(titlesOf);
  const bases = (names.length ? names : [seriesTitle].filter(Boolean)).sort((a, b) => a.length - b.length);
  const number = new Map(shows.map((s) => [s, (s.title && numberIn(s.title, bases)) || 1]));
  const all = [...shows].sort((a, b) => inOrder(a, b, number));
  const parts = all.filter((s) => s.part);
  const others = all.filter((s) => !s.part && !s.far && s.n);
  const like = usual(parts);
  const sides = others.filter((s) => isSide(s, bases, like));
  const closeTo = (s) => Math.max(0, ...titlesOf(s).map((t) => alike(t, seriesTitle)));
  const own = parts.map((show) => ({ show, v: closeTo(show) })).filter((x) => x.v >= 0.85).sort((a, b) => b.v - a.v)[0]?.show;
  const line = parts.map((s) => ({ id: s.id, n: s.n, season: s.hint || null, year: s.year ?? null, open: !!s.open, short: SHORT.has(s.format), slow: s.format === 'OVA', own: s === own, loose: !!s.loose, spare: !!s.spare, names: s.names }));
  let laid = align(line, rows);
  // An episode too many: it may be a special with a name of its own among those of a season (Ghost Stories' 19th).
  if (laid.rest.some((r) => !looksExtra(r))) {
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
  for (const e of extras) e.rows.sort((a, b) => a.season - b.season || a.episode - b.episode);
  const left = runsOf(rest.filter((r) => !named.has(r)));
  const filled = fillRuns(left, others.filter((s) => !sides.includes(s)), bases, rest);
  for (const run of left.filter((r) => r.length >= WHOLE && !filled.some((f) => f.run.includes(r[0])))) {
    const fit = all.filter((s) => s.far && s.n === run.length && s.year && run[0].year && then(s, run[0]) && !filled.some((f) => f.show === s));
    if (fit.length === 1) filled.push({ show: fit[0], run });
  }
  for (const { show, run } of filled) seasons.push({ show, rows: run });
  const gone = new Set(filled.flatMap((f) => f.run));
  const inSeason = new Map(); // IMDb season -> ids of the entries in it
  for (const s of seasons) for (const r of s.rows ?? []) if (r) { if (!inSeason.has(r.season)) inSeason.set(r.season, new Set()); inSeason.get(r.season).add(s.show.id); }
  const still = () => runsOf(left.flat().filter((r) => !gone.has(r)));
  // As long as one special that belongs to the season beside it, and to no other. Of two, the one of that very year, or the one whose
  // title does not say what it is about: the names here are not the other's.
  const free = new Set(sides.filter((s) => !s.named && !extras.some((e) => e.show === s)));
  for (const run of still()) {
    const beside = [...(inSeason.get(run[0].season) ?? [])];
    let fit = [...free].filter((s) => s.n === run.length && run.some((r) => then(s, r)) && (beside.length ? beside.some((id) => s.near?.has(id)) : s.n > 1) && (s.n > 1 || nameless(s, bases) || NUMBERED.test(run[0].title ?? '')));
    for (const likelier of [(s) => run.some((r) => r.year === s.year), (s) => nameless(s, bases)]) if (fit.length > 1 && fit.some(likelier)) fit = fit.filter(likelier);
    if (fit.length === 1) { free.delete(fit[0]); extras.push({ show: fit[0], rows: run }); for (const r of run) gone.add(r); }
  }
  // A season of IMDb's with nothing of theirs in it: MyAnimeList has no entry for it, or only films, or nobody linked it.
  const lone = new Map();
  for (const r of rest) if (r.season > 0 && !inSeason.has(r.season) && !named.has(r) && !gone.has(r) && !looksExtra(r)) { if (!lone.has(r.season)) lone.set(r.season, []); lone.get(r.season).push(r); }
  const now = new Date().getFullYear();
  for (const list of lone.values()) {
    list.sort((a, b) => a.episode - b.episode);
    const season = list.slice(0, list.findLastIndex((r) => r.rating != null || (r.year && r.year < now)) + 1); // what is only announced has not aired
    if (season.length < WHOLE || !season.some((r) => r.rating != null)) continue;
    // Or the one that has no place yet and started when it did: with that number in its title, or about as many episodes.
    const no = season[0].season;
    const left = [...seasons.filter((s) => !s.rows && s.show?.n && [null, no].includes(s.show.hint || null)).map((s) => s.show), ...others.filter((s) => s.next && !sides.includes(s) && !seasons.some((x) => x.show === s))].filter((s) => then(s, season[0]));
    const near = left.filter((s) => Math.abs(s.n - season.length) <= Math.max(2, season.length * 0.1));
    const said = left.filter((s) => no > 1 && numberIn(s.title, bases) === no && s.n >= season.length * 0.8);
    const [show = null] = said.length === 1 ? said : near.length === 1 ? near : [];
    // Fewer than it has: every one at its own number.
    const at = new Map(season.map((r, i) => [show && show.n > season.length && season.at(-1).episode <= show.n ? r.episode : i + 1, r]));
    const its = show ? Array.from({ length: show.n }, (_, i) => at.get(i + 1) ?? null) : season;
    const known = seasons.find((s) => show && s.show === show);
    if (known) known.rows = its; else seasons.push({ show, rows: its });
    for (const r of season) gone.add(r);
  }
  const airing = new Set(seasons.filter((s) => s.show?.open && s.rows).map((s) => s.rows.findLast(Boolean)).map((r) => `${r.season}:${r.episode + 1}`));
  const apart = (run) => run.reduce((out, r) => { if (out.length && looksExtra(out.at(-1)[0]) === looksExtra(r)) out.at(-1).push(r); else out.push([r]); return out; }, []);
  for (const run of still().flatMap((r) => (r.length < WHOLE ? [r] : apart(r)))) {
    if (airing.has(`${run[0].season}:${run[0].episode}`)) continue; // the next episodes of a season on air, rated by someone already
    // As many episodes as a season, beyond what MyAnimeList counts for the ones beside them.
    if (run.length >= WHOLE && !run.some(looksExtra)) seasons.push({ show: null, rows: run });
    else if (run.some((r) => r.title && !NUMBERED.test(r.title))) extras.push({ show: null, rows: run }); // one without a name says nothing
  }
  const at = (e) => { const r = e.rows?.find(Boolean); return r ? r.season * 10000 + r.episode : null; };
  // As IMDb has them; one it does not have goes where it aired.
  const list = seasons.filter((s) => s.rows).sort((a, b) => at(a) - at(b));
  for (const s of seasons.filter((x) => !x.rows)) list.splice(airedAfter(list, s.show), 0, s);
  return { seasons: list, extras: extras.sort((a, b) => at(a) - at(b)) };
}
