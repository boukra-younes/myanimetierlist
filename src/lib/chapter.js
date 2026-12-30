// What counts as main story. AniList has no "canon" flag, and marks some chapters everyone has to see as specials
// (Attack on Titan's Final Chapters), so this one rule decides it for scores, watch order, watch time and new sequels.
export const SERIES_FORMATS = new Set(['TV', 'TV_SHORT', 'ONA']);
export const STORY_FORMATS = new Set([...SERIES_FORMATS, 'MOVIE']);
export const EXTRA_FORMATS = new Set(['OVA', 'SPECIAL']);
const FEATURE = 60; // minutes of one episode, as long as a film
const RUN = 120; // minutes all together

/** As long as a film, or a run of episodes: more than the bonus episode that comes with a disc. */
export const isLong = (show) => show?.duration >= FEATURE || (show?.duration ?? 0) * (show?.episodes ?? 0) >= RUN;

/**
 * Whether a part of a story's sequel chain is a chapter of it. Series and films are. A special or OVA is one when the
 * story goes on both before and after it, or when it is long and AniList does not hang it off a parent series.
 * `types`: the relation types the show has.
 */
export function isChapter(format, types, long) {
  if (!EXTRA_FORMATS.has(format)) return !format || STORY_FORMATS.has(format);
  const has = new Set(types);
  if (has.has('SEQUEL') && has.has('PREQUEL')) return true;
  // Another version of one series that leads into its sequel (Steins;Gate 0's Divide by Zero).
  if (has.has('SEQUEL') && has.has('ALTERNATIVE') && !has.has('PARENT')) return true;
  return !!long && !has.has('PARENT') && (has.has('SEQUEL') || has.has('PREQUEL'));
}

/** The same for a series record { f, e, long, recap }. */
export const recordIsChapter = (rec) => !!rec && !rec.recap && isChapter(rec.f, rec.e.map(([type]) => type), rec.long);

/** Whether the linked show `id` is a chapter: by its own record, or by its format alone while that is not known. */
export const leadsOn = (records, id, format) => (records.has(id) ? recordIsChapter(records.get(id)) : !format || STORY_FORMATS.has(format));

const SUMMED = new Set(['SUMMARY', 'COMPILATION']);
/**
 * Whether a film or special only tells again what a series already told. `linksOf(id)`: its links [[type, id, format]],
 * or undefined when they are not known; `yearOf(id)`: when it came out. True when
 *  - a show it is linked to names it as its summary (Haikyu's and Made in Abyss' compilation films), or
 *  - it is a film that is another version of an older series, and neither it nor the films before it go on from a
 *    series (Attack on Titan's Crimson Bow and Arrow). Mugen Train is older than the season made from it, and Heaven's
 *    Feel goes on from Fate/Zero: those are story.
 */
export function isRecap(id, format, linksOf, yearOf) {
  if (format !== 'MOVIE' && !EXTRA_FORMATS.has(format)) return false;
  const links = linksOf(id) ?? [];
  if (links.some(([type, , f]) => type === 'CONTAINS' && SERIES_FORMATS.has(f))) return true;
  if (links.some(([, other]) => linksOf(other)?.some(([type, to]) => to === id && SUMMED.has(type)))) return true;
  if (format !== 'MOVIE' || !links.some(([type, other, f]) => type === 'ALTERNATIVE' && SERIES_FORMATS.has(f) && yearOf(other) < yearOf(id))) return false;
  const seen = new Set();
  const goesOn = (film) => !seen.has(film) && !!seen.add(film)
    && (linksOf(film) ?? []).some(([type, other, f]) => type === 'PREQUEL' && (SERIES_FORMATS.has(f) || (f === 'MOVIE' && goesOn(other))));
  return !goesOn(id);
}
