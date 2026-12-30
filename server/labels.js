// What a season is called: its number, which part of it an entry is, and the name it has beside the series' own.
// All of it comes from the titles, and from where the entries sit in IMDb's seasons.
import { plain } from './align.js';

const FOREIGN = /(?!\p{Script=Latin})\p{L}/u; // letters of another script: nothing to compare with an English title
/** The titles of a show in Latin letters, the main one first. */
export const titlesOf = (show) => [show.title, ...(show.altTitles ?? [])].filter((t) => t && !FOREIGN.test(t));

const ends = (title) => [...title.matchAll(/[\p{L}\p{N}](?![\p{L}\p{N}])|\p{L}(?=\p{N})/gu)].map((m) => m.index + m[0].length);
const trimmed = (t) => t.replace(/^[^\p{L}\p{N}(["“√]+/u, '').trim();
/** What a title says beyond the series' own (`bases`): "Kaiju No. 8: Hoshina's Day Off" -> "Hoshina's Day Off". */
export function beyond(title, bases) {
  const own = new Set(bases.map(plain).filter(Boolean));
  const cut = ends(title).reverse().find((at) => own.has(plain(title.slice(0, at)))) ?? 0;
  return cut ? trimmed(title.slice(cut)) : title.trim();
}

/** What a special is called next to its series (`bases`): "Haikyu!! (OVA)" -> "OVA". */
export function beside(title, bases) {
  let own = beyond(title, bases).replace(/[\s:,]+$/, '');
  const kind = /^[([]([^()[\]]+)[)\]]$/.exec(own)?.[1];
  if (kind) own = /\d/.test(kind) ? title : kind; // "(2018)" says nothing
  // A sign that stood around it: "~School Days~" without the one in front.
  const sign = /[-~–—]$/.exec(own)?.[0];
  if (sign && !new RegExp(`(?:^|\\s)${sign}`).test(own)) own = own.slice(0, -1).trim();
  return own || title;
}

const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };
const WORDS = { first: 1, second: 2, two: 2, third: 3, three: 3, fourth: 4, fifth: 5, sixth: 6 };
const count = (w) => Number.parseInt(w, 10) || ROMAN[w.toLowerCase()] || WORDS[w.toLowerCase()] || null;

const NUMERAL = '\\d{1,2}|viii|vii|vi|iv|ix|iii|ii|v';
const SEASON = [new RegExp(`\\b(?:season|volume|series|stage)\\s+(${NUMERAL})\\b`, 'i'), /\bS(\d{1,2})\b/, /\b(\d{1,2})(?:st|nd|rd|th)\s+(?:season|series|stage)\b/i, /(?:\bthe\s+)?\b(first|second|third|fourth|fifth|sixth)\s+(?:season|series|stage|plate)\b/i];
const PART = [/\b(?:part|cour)\s*(\d|iii|ii|iv|i|two|three)\b/i, /\b(2nd|second|3rd|third|4th|fourth)\s+(?:cour|part|half)\b/i];
/** A bare number right after the series' name: "Overlord III", "Bungo Stray Dogs 4", "Strike the Blood Second". Not "V-Force", "1/2" or "2045". */
const BARE = new RegExp(`^(?:(${NUMERAL})(?![\\p{L}\\p{N}/.]|-\\p{L})|(\\d{1,2})(?:st|nd|rd|th)(?=\\s*(?:$|[^\\p{L}\\p{N}\\s]))|(second|third|fourth|fifth|sixth)$)`, 'iu');
/** The season a title numbers itself: "… Season 3", "… 3rd Season", or with the series' own names (`bases`) "… III" and "… 3". */
export function numberIn(title, bases) {
  const t = title.normalize('NFKC');
  for (const p of SEASON) { const m = p.exec(t); if (m) return count(m[1]); }
  const own = bases && BARE.exec(beyond(t, bases));
  const n = own ? count(own[1] ?? own[2] ?? own[3]) : null;
  return n > 1 && n < 30 ? n : null;
}
/** The part of a season a title says it is ("Part 2", "2nd Cour", "Second Half"), or null. */
export function partIn(title) {
  for (const p of PART) { const m = p.exec(title); if (m) return count(m[1]); }
  return /\bkou?han(?:-hen)?\b/i.test(title) ? 2 : null;
}

const NOISE = [/\((?:tv|\d{4})\)/i, /\btv\b/i, /\bkou?han-hen\b/i];
/** A title that is not the series' name and more: without what the two begin with, or without that name further on. */
function apart(title, bases) {
  const starts = new Set(bases.flatMap((b) => ends(b).map((at) => plain(b.slice(0, at)))));
  const cut = ends(title).reverse().find((at) => starts.has(plain(title.slice(0, at))) && (/^[!?.]*\s*(?::|[-–—]\s|\s[-–—])/.test(title.slice(at)) || plain(title.slice(0, at)).split(' ').length > 3));
  if (cut) return trimmed(title.slice(cut)) || title;
  for (const b of bases) { // "Steel Ball Run JoJo's Bizarre Adventure"
    const at = b.length > 5 ? title.toLowerCase().indexOf(b.toLowerCase()) : -1;
    if (at > 0) return `${title.slice(0, at)} ${title.slice(at + b.length)}`;
  }
  return title;
}
/** A title without its part, and with `numbers` false without its season number: "Season 3: The Culling Game Part 1" -> "The Culling Game". */
function nameIn(title, bases, numbers = false) {
  let t = beyond(title.normalize('NFKC'), bases);
  if (t === title.normalize('NFKC').trim()) t = apart(t, bases);
  else if (!numbers) t = t.replace(BARE, '');
  // A number at the start, or one nothing belongs to ("Second Half War" is a name).
  for (const p of [...PART, ...(numbers ? [] : SEASON), ...NOISE]) {
    const m = p.exec(t);
    if (m && (!t.slice(0, m.index).trim() || /^\s*(?:$|[^\p{L}\p{N}\s])/u.test(t.slice(m.index + m[0].length)))) t = `${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`;
  }
  return t.replace(/\s+/g, ' ').replace(/(\S)\s[-~–—](\S[^-~–—]*)[-~–—](?=\s|$)/g, '$1: $2').replace(/[\s:\-–—~,(["“]+$/u, '').replace(/^[^\p{L}\p{N}(["“√]+/u, '').trim().replace(/^[-~"“([]\s*(.*?)\s*[-~"”)\]]$/u, '$1');
}

/** The series' own names: IMDb's, and its first entry's without what makes that one a season ("… Season 1", "… S1", "… Part I", "… (2016)"). */
const basesOf = (seriesTitle, show) => [seriesTitle ?? '', ...(show ? titlesOf(show) : [])].filter(Boolean)
  .flatMap((t) => [t, t.replace(/[\s:\-–—]*(?:\((?:tv|\d{4})\)|\btv\b|\bseasons?\s+[\d\s&-]+|\bs1|\bpart\s+(?:1|i))\s*$/i, '')]);

/** "FINAL SEASON" -> "Final Season"; a single word in capitals stays as it is. */
const calm = (t) => (/\p{Ll}/u.test(t) || !/\p{L}\s+\S*\p{L}/u.test(t) ? t : t.toLowerCase().replace(/(^|[\s(["“\-–—/])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
  .replace(/\b(?:Ii|Iii|Iv|Vi|Vii|Viii|Ix)\b/g, (n) => n.toUpperCase()).replace(/(?<=[^\s:] )(?:A|An|And|For|In|Of|On|Or|The|To)(?= )/g, (w) => w.toLowerCase()));

const SHORT = new Set(['OVA', 'SPECIAL']);
/** IMDb's season it starts in; `from` is the series, where that is another one. */
const seasonOf = ({ rows, from }) => { const r = rows?.find(Boolean); return r ? `${from ?? ''}:${r.season}` : null; };
/**
 * Adds to each of `seasons` ([{ show or null, rows, from }], in order; one at the end that is `aside` is no season) `no`: the season's
 * number (null: it only has a name), `name`: what the season is called, `part`: which part of it this is (null: all of it), and `also`:
 * what the part is called.
 */
export function label(seasons, seriesTitle) {
  const first = seasons.find((s) => s.show)?.show;
  const bases = basesOf(seriesTitle, first);
  const list = seasons.map((s) => {
    const titles = s.show ? titlesOf(s.show) : [];
    const main = titles[0] ?? s.show?.title ?? '';
    const sure = main ? numberIn(main, s.show === first ? basesOf(seriesTitle) : bases) : null;
    return {
      ...s, main, sure, other: titles.slice(1).map((t) => numberIn(t)).find(Boolean) ?? null, half: partIn(main),
      short: SHORT.has(s.show?.format), year: s.show?.year ?? null, at: seasonOf(s), size: s.rows?.length ?? s.show?.n ?? 0,
      name: main ? nameIn(main, bases) : '',
    };
  });

  /** The number it gives itself, as far as that can be believed after season `no`: "Black Jack 21" is no season, and other titles count other ways. */
  const saidOf = (s, no) => (s.sure ? (s.sure <= no + 5 || numberIn(s.main) ? s.sure : null) : no && s.other <= no + 2 ? s.other : null);

  // Which belong together: parts of a season, and what IMDb and the link list both have in one season.
  const groups = [];
  let no = 0; // about where the count is
  for (const s of list) {
    s.said = saidOf(s, no);
    const group = groups.at(-1);
    const last = group?.at(-1);
    const later = s.said > no; // it numbers itself as a season after this one
    const same = s.at !== null && s.at === last?.at;
    const hints = [last?.show?.hint, s.show?.hint].filter(Boolean);
    // "Soul Land 2" with a title of its own there is not the second season of Soul Land.
    const another = s.at !== null && last?.at && s.from !== last.from && !s.half;
    s.apart = another && !!s.said && s.said === no;
    if (s.aside) groups.push([s]);
    else if (group && (
      (s.said && s.said === no && !another && group.some((x) => x.said === no))
      || (s.half > 1 && (!later || (same && !s.sure)) && !(s.year > last.year + 2)) // Lupin's "Part 5" is a series of its own
      || (same && !later && (hints.length < 2 || hints[0] === hints[1]))
    )) group.push(s);
    else { groups.push([s]); no = later ? s.said : no + !s.apart; }
  }

  // Their numbers: what the titles say, or one more than the season before.
  const many = groups.some((g) => g.some((s) => !s.short));
  no = 0;
  groups.forEach((g, i) => {
    const said = g.map((s) => s.said).find(Boolean);
    let mine = null;
    if (said > no && !g[0].aside) mine = said;
    else if (!g[0].aside && !g[0].apart) {
      // Between two that count themselves (season 2, an arc of six episodes, season 3) there is no number for it.
      const brief = g.reduce((n, s) => n + s.size, 0) < 7;
      const later = groups.slice(i + 1).flat().map((s) => (brief ? s.said : !s.name && s.sure)).find((n) => n > Math.max(no, 1));
      if (!i || (!(many && g.every((s) => s.short)) && !(later && later <= no + 1))) mine = no + 1;
    }
    if (mine) no = mine;
    for (const s of g) {
      // A number that is not the season's belongs to its name ("Monogatari Series Second Season").
      if (s.apart) s.name = s.main;
      else if (s.sure && s.sure !== mine) s.name = nameIn(s.main, bases, true).replace(/^\d+: (?=\S)/, '');
      // IMDb has the series under the name of a later season (Digimon Frontier).
      else if (!s.name && !s.sure && plain(s.main) === plain(seriesTitle) && plain(list[0].main) !== plain(seriesTitle)) s.name = nameIn(s.main, basesOf('', first));
    }
    // A name all its parts share is the season's.
    const shared = g.every((s) => plain(s.name) === plain(g[0].name) || beyond(s.name, [g[0].name]) !== s.name) ? g[0].name : '';
    g.forEach((s, k) => {
      s.no = mine;
      s.also = !shared ? s.name : plain(s.name) === plain(shared) ? '' : beyond(s.name, [shared]).replace(/^\d+$/, '');
      s.name = shared;
      s.part = g.length > 1 ? k + 1 : null;
    });
  });
  return list.map(({ show, rows, no: n, part, name, also }) => ({ show, rows, no: n, part, name: name ? calm(name) : null, also: also ? calm(also) : null }));
}
