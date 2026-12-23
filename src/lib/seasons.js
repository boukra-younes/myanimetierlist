// The watch time of a whole story: every season of a show, with the films and long specials that carry the story on.
import { getSeriesRecords } from './anilist.js';
import { bingeOf, formatBinge } from './binge.js';
import { loadCards } from './cards.js';
import { EXTRA_FORMATS as EXTRA, SERIES_FORMATS as SERIES, isChapter, isLong } from './chapter.js';

const CHAIN = new Set(['SEQUEL', 'PREQUEL']);
const RETOLD = new Set(['ALTERNATIVE', 'SUMMARY', 'COMPILATION', 'CONTAINS']);

const chainOf = (records, id) => (records.get(id)?.e ?? []).filter(([type]) => CHAIN.has(type)).map(([, other]) => other);

/** Everything joined to `id` by sequels and prequels, and which of those have no record yet. */
export function storyChain(id, records) {
  const seen = new Set([id]);
  const missing = [];
  const line = [id];
  for (let at = 0; at < line.length; at++) {
    const here = line[at];
    const rec = records.get(here);
    if (!rec) { missing.push(here); continue; }
    const links = chainOf(records, here);
    // Steins;Gate goes on into Steins;Gate 0 only through a special that is listed as its alternative version. Two
    // series that are each other's alternative version are remakes, and stay apart.
    if (links.length) for (const [type, other, format] of rec.e) if (type === 'ALTERNATIVE' && (EXTRA.has(format) || EXTRA.has(rec.f))) {
      if (!records.has(other)) missing.push(other);
      else if (chainOf(records, other).length) links.push(other);
    }
    for (const other of links) if (!seen.has(other)) { seen.add(other); line.push(other); }
  }
  return { ids: line, missing };
}

/**
 * { minutes, seasons, films, parts: [{ id, title, year, binge }], unknown } for the story `id` is part of, or null when
 * it is a single show, not a chapter of the story itself, or not fully known. Nothing is counted twice: a film that a
 * season tells again is left out, and so is what has not come out yet.
 */
export function wholeStory(id, records, cards) {
  const { ids, missing } = storyChain(id, records);
  if (missing.length || ids.length < 2) return null;
  const formatOf = (x) => records.get(x).f ?? cards.get(x)?.format;
  const series = new Set(ids.filter((x) => SERIES.has(formatOf(x))));
  // Another version of a season in this story is not extra time: Mugen Train became a season, the Rebuild films tell
  // Evangelion anew. One that itself goes on from a series is a story of its own (Heaven's Feel after Fate/Zero).
  const again = (x, s) => !(cards.get(s)?.year < cards.get(x)?.year) || !records.get(x).e.some(([type, , f]) => type === 'PREQUEL' && SERIES.has(f));
  const retold = (x) => records.get(x).recap || records.get(x).e.some(([type, other]) => RETOLD.has(type) && series.has(other) && again(x, other))
    || [...series].some((s) => again(x, s) && records.get(s).e.some(([type, other]) => RETOLD.has(type) && other === x));
  const chapter = (x) => {
    const format = formatOf(x);
    return !!format && isChapter(format, records.get(x).e.map(([type]) => type), isLong(cards.get(x))) && !records.get(x).recap && !(format === 'MOVIE' && retold(x));
  };
  const out = (x) => !['NOT_YET_RELEASED', 'CANCELLED'].includes(cards.get(x)?.airing);
  if (!chapter(id) && !(formatOf(id) === 'MOVIE' && retold(id))) return null;
  const parts = ids.filter((x) => out(x) && chapter(x))
    .map((x) => ({ id: x, title: cards.get(x)?.title ?? '', year: cards.get(x)?.year, format: formatOf(x), binge: bingeOf(cards.get(x)) }))
    .sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999));
  const timed = parts.filter((p) => p.binge);
  if (parts.length < 2 || timed.length < 2) return null;
  const seasons = parts.filter((p) => SERIES.has(p.format)).length;
  return { minutes: timed.reduce((n, p) => n + p.binge.minutes, 0), seasons, films: parts.length - seasons, parts, unknown: parts.length - timed.length };
}

/** "4 seasons", or "5 parts" when films or specials are among them. */
export const countOf = (story) => `${story.parts.length} ${story.films ? 'parts' : 'seasons'}`;
/** "all 4 seasons", "both parts". */
export const allOf = (story) => (story.parts.length === 2 ? `both ${story.films ? 'parts' : 'seasons'}` : `all ${countOf(story)}`);

/** What the total is made of, for a tooltip. */
export const partsNote = (story) => `${story.parts.map((p) => `${p.title}: ${p.binge ? formatBinge(p.binge.minutes) : 'length unknown'}`).join('\n')}`;

/** Map of id -> wholeStory for the shows that have one. */
export async function loadStories(ids) {
  const wanted = [...new Set(ids.map(String))];
  let records = await getSeriesRecords(wanted, undefined, () => {});
  let ask = [];
  for (let round = 0; round < 4; round++) {
    const next = [...new Set(wanted.flatMap((id) => storyChain(id, records).missing))].filter((id) => !ask.includes(id));
    if (!next.length) break;
    ask = [...ask, ...next];
    records = await getSeriesRecords(next, undefined, () => {});
  }
  const linked = wanted.filter((id) => storyChain(id, records).ids.length > 1);
  const { cards } = await loadCards(linked.flatMap((id) => storyChain(id, records).ids));
  return new Map(linked.map((id) => [id, wholeStory(id, records, cards)]).filter(([, story]) => story));
}
