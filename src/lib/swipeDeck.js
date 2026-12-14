// Which shows belong in the swipe deck.
const STARTS = ['TV', 'TV_SHORT', 'ONA', 'MOVIE'];

/** Ids of the earlier series or movies a show continues, from its relations. */
export const followsOf = (relations) => relations.filter((r) => r.type === 'PREQUEL' && STARTS.includes(r.format) && r.id).map((r) => String(r.id));

/** A later season of something not watched yet: a poor thing to meet first. */
export const laterSeason = (show, watched) => !!show.follows?.length && !show.follows.some((id) => watched.has(id));

export function buildDeck(shows, { gone, collection, watched, include, later, genre, year, format, min, means }) {
  return shows.filter((s) => !gone.has(s.id)
    && (include || !collection.has(s.id))
    && (later || !laterSeason(s, watched))
    && !s.versionOf?.some((id) => watched.has(id))
    && (!genre || s.genres.includes(genre))
    && (!year || String(s.year) === year)
    && (!format || s.format === format)
    && (!min || !(means[s.id] < min)));
}

/** Which way a drag went, or null when it was not far enough. */
export function direction(dx, dy) {
  if (Math.abs(dx) > 90 && Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'add' : 'skip';
  if (dy < -100 && Math.abs(dy) > Math.abs(dx)) return 'seen';
  return null;
}
