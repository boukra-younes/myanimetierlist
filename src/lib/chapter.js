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
  return !!long && !has.has('PARENT') && (has.has('SEQUEL') || has.has('PREQUEL'));
}

/** The same for a series record { f, e, long }. */
export const recordIsChapter = (rec) => !!rec && isChapter(rec.f, rec.e.map(([type]) => type), rec.long);
