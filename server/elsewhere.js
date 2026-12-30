// Seasons that IMDb keeps as a series of their own ("Bleach: Thousand-Year Blood War"). Nobody links those, so they are found by name:
// the daily copy has IMDb's other animated series too, with everything each is called (scripts/imdb-sync.mjs).
import { nameKey, nameWords } from '../shared/nameKey.js';
import { looksExtra } from './align.js';
import { arrange } from './seasons.js';

const MOST = 120; // names looked for at a time

/**
 * What a show may be called there: [{ key, whole }], the likeliest first. Its titles, and what they begin with, down to the series'
 * own name (`bases`): "Bleach: Thousand-Year Blood War - The Conflict" is a season of "Bleach: Thousand-Year Blood War".
 */
export function callings(show, bases = []) {
  // A short synonym ("OVA", "SAO") could be anything.
  const titles = [show.title, ...(show.altTitles ?? [])].filter(Boolean).map(nameWords).filter((w, i) => w.length && !(i && /^[a-z0-9]{1,3}$/.test(w.join(''))));
  const own = bases.map(nameKey).filter(Boolean);
  const out = new Map(titles.map((words) => [words.join(''), true]));
  const parts = [];
  for (const words of titles) {
    for (let n = words.length - 1; n > 0; n--) {
      const key = words.slice(0, n).join('');
      if (key.length < 6 || own.some((k) => k.startsWith(key))) break;
      parts.push(key);
    }
  }
  for (const key of parts.sort((a, b) => b.length - a.length)) if (!out.has(key)) out.set(key, false);
  return [...out].map(([key, whole]) => ({ key, whole }));
}

/** Could it have aired there? With only the beginning of its name in common it may be a later season. */
function aired(show, series, whole) {
  if (!show.year || !series.year) return false;
  return show.year >= series.year - 1 && (show.year <= (series.until ?? series.year) + 1 || (!whole && !series.until));
}

/** Which of `found` ([{ imdb, year, until, keys }]) a show with these `names` (see callings) can be: their ids, the likeliest first. */
export function candidates(show, names, found) {
  const fits = [];
  names.forEach(({ key, whole }, rank) => {
    for (const s of found) if (s.keys?.includes(key) && aired(show, s, whole)) fits.push({ imdb: s.imdb, whole, rank, off: Math.abs(show.year - s.year) });
  });
  fits.sort((a, b) => b.whole - a.whole || (a.whole ? a.off - b.off || a.rank - b.rank : a.rank - b.rank || a.off - b.off));
  return [...new Set(fits.map((f) => f.imdb))].slice(0, 3);
}

const ratedIn = (rows) => rows.filter((r) => r?.rating != null).length;
/** Something beside a show, by what it calls itself. An OVA may be a series like any other. */
export const isSpecial = (show) => show.format === 'SPECIAL' || /\b(?:specials?|recaps?|picture drama|digest)\b/i.test(show.title ?? '');
/** A special is there as a season or a series of its own (`laid`: all that is in it), and not some of the episodes of a longer one. */
function itsOwn({ show, rows }, laid, all, title) {
  if (!(isSpecial(show) || show.n < 4) || nameKey(show.title ?? '') === nameKey(title ?? '')) return true;
  const seasons = new Set(rows.filter(Boolean).map((r) => r.season));
  const there = all.filter((r) => seasons.has(r.season) && !looksExtra(r));
  const used = new Set(laid.flatMap((s) => s.rows ?? []));
  const left = there.filter((r) => !used.has(r)).length;
  return left < 2 || left < there.length / 2;
}

/**
 * Looks for `shows` among IMDb's series, `except` for the one they are not in. They are as arrange takes them, and `strict`: only under
 * their full names, `side`: a special, `gap`: so many of its episodes are missing where it is, `kept`: only those are looked for.
 * `get` reads the database, `readRows` the episodes of a series; `bases`: the names of the series they belong to; `rivals`: its other
 * shows, which come first where one of these goes by their name.
 * Map of show id -> { imdb, title, rows: [row or null for each episode], fills: these are the missing ones, extra: some of the specials
 * there } for those that were found.
 */
export async function elsewhere(shows, { get, readRows, except, bases, rivals = [] }) {
  const out = new Map();
  const names = new Map(shows.map((s) => [s, callings(s, bases).filter((n) => n.whole || !s.strict)]));
  const keys = [...new Set([...names.values()].flat().sort((a, b) => b.whole - a.whole).map((n) => n.key))].slice(0, MOST);
  if (!keys.length) return out;
  const found = (await get(`imdb_series?keys=ov.{${keys.map(encodeURIComponent).join(',')}}&select=imdb,title,year,until,keys&limit=200`)).filter((s) => s.imdb !== except);
  const near = new Map(shows.map((s) => [s, candidates(s, names.get(s), found)]));
  // Specials whose names begin alike are one series, and one of them may be the only one that has IMDb's name for it (Overlord's shorts).
  for (const s of shows) {
    const mine = new Set(s.side && !near.get(s).length ? names.get(s).map((n) => n.key) : []);
    const kin = mine.size && shows.find((x) => x.side && near.get(x).length && names.get(x).some((n) => mine.has(n.key)));
    if (kin) near.set(s, near.get(kin).filter((id) => aired(s, found.find((x) => x.imdb === id), false)));
  }
  const ids = [...new Set([0, 1, 2].flatMap((turn) => shows.map((s) => near.get(s)[turn])).filter(Boolean))].slice(0, 12);
  if (!ids.length) return out;
  const [links, ...lists] = await Promise.all([get(`mal_imdb?imdb=in.(${ids.join(',')})&select=mal_id,imdb,season`), ...ids.map(readRows)]);
  const series = new Map(ids.map((id, i) => {
    const s = found.find((x) => x.imdb === id);
    // What the link list has there belongs to those shows.
    const theirs = links.filter((l) => l.imdb === id && !shows.some((x) => x.id === l.mal_id)).map((l) => l.season);
    return [id, {
      title: s.title ?? null, rows: theirs.includes(null) ? [] : lists[i].filter((r) => !theirs.includes(r.season)),
      others: rivals.filter((r) => candidates(r, callings(r).filter((n) => n.whole), [s]).length),
    }];
  }));
  // The other half of a show that IMDb has as two series of one name.
  for (const id of ids) {
    const { title, rows } = series.get(id);
    const half = shows.find((s) => s.gap && s.gap === rows.length && near.get(s).includes(id));
    if (half && !out.has(half.id)) { out.set(half.id, { imdb: id, title, rows, fills: true }); series.get(id).rows = []; }
  }
  for (let turn = 0; turn < 3; turn++) {
    for (const id of ids) {
      const { title, rows, others } = series.get(id);
      const here = shows.filter((s) => !s.kept && !out.has(s.id) && near.get(s)[turn] === id);
      if (!here.length || !ratedIn(rows)) continue;
      const take = (list, extra) => { for (const s of list) if (s.show && ratedIn(s.rows ?? []) && here.some((x) => x.id === s.show.id)) out.set(s.show.id, { imdb: id, title, rows: s.rows, ...(extra && { extra }) }); };
      const free = () => { const used = new Set([...out.values()].flatMap((o) => o.rows)); return rows.filter((r) => !used.has(r)); };
      const lay = (parts, beside = []) => arrange([
        ...[...parts, ...others.map((s) => ({ ...s, spare: true }))].map((s) => ({ ...s, part: true, hint: null, loose: true })),
        ...beside.map((s) => ({ ...s, part: false, near: new Set(parts.map((x) => x.id)) })),
      ], free(), null);
      // A film on MyAnimeList that AniList has as a series (FLCL Progressive): as long as it is there.
      const line = here.map((s) => ({ ...s, n: s.n === 1 && s.format === 'TV' ? null : s.n }));
      const seasons = line.filter((s) => !s.side);
      // Where no season is, and no special has its whole name or just its episodes, one is only known by the names of those: a dub of
      // Sailor Moon has a few left over.
      const { keys } = found.find((s) => s.imdb === id);
      const called = seasons.length > 0 || [...out.values()].some((o) => o.imdb === id) || here.some((s) => s.n === rows.length || names.get(s).some((n) => n.whole && keys.includes(n.key)));
      const sides = line.filter((s) => s.side).map((s) => ({ ...s, named: !called }));
      if (seasons.length) { // specials beside them get what they leave
        const laid = lay(seasons, sides);
        take(laid.seasons);
        take(laid.extras, true);
      } else { // the episodes with their names, or a season of their own
        take(arrange(sides.map((s) => ({ ...s, part: false })), rows, title).extras, true);
        const laid = called ? lay(sides.filter((s) => !out.has(s.id))).seasons.filter((s) => s.show && s.rows) : [];
        take(laid.filter((s) => itsOwn(s, [...laid, ...out.values()], rows, title)));
      }
      series.get(id).rows = free();
    }
  }
  // Where one special is, the others may be as well, whatever they are called: by the names of their episodes.
  for (const id of new Set([...out].filter(([x]) => shows.some((s) => s.side && s.id === x)).map(([, o]) => o.imdb))) {
    const { title, rows } = series.get(id);
    const left = shows.filter((s) => s.side && !out.has(s.id)).map((s) => ({ ...s, part: false }));
    for (const e of left.length ? arrange(left, rows, title).extras : []) if (e.show && ratedIn(e.rows)) out.set(e.show.id, { imdb: id, title, rows: e.rows, extra: true });
  }
  return out;
}

const grams = (key) => { const out = new Set(); for (let i = 0; i < key.length - 2; i++) out.add(key.slice(i, i + 3)); return out; };
/** Do two shows have nothing of their names in common? The link list has a few in a series that is not theirs. `names`, `others`: titles. */
export function strangers(names, others) {
  const mine = names.map(nameKey).filter(Boolean).map(grams), theirs = others.map(nameKey).filter(Boolean).map(grams);
  const shared = (a, b) => [...a].filter((g) => b.has(g)).length / Math.max(1, Math.min(a.size, b.size));
  return !!mine.length && !!theirs.length && mine.every((a) => theirs.every((b) => shared(a, b) < 0.3));
}
