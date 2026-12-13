// Turning API metadata into entries for the tier list and the watchlist.
import { mediaKey } from "./media.js";

/** A list item. No status or score: the person hasn't told MAL (or us) anything about this show yet. */
export const toListItem = (m) => ({
  id: String(m.malId),
  title: m.title || `#${m.malId}`,
  status: "",
  score: 0,
  img: m.cover || "",
  ...(m.genres?.length ? { genres: m.genres } : {}),
  ...(m.year ? { year: m.year } : {}),
  ...(m.alPopularity ? { alPopularity: m.alPopularity } : {}),
  ...(m.malMembers ? { members: m.malMembers } : {}),
});

export const toWatchEntry = (m) => ({
  id: mediaKey(m),
  title: m.title,
  ...(m.malId ? { malId: m.malId } : {}),
  ...(m.alId ? { alId: m.alId } : {}),
  ...(m.cover ? { img: m.cover } : {}),
  ...(m.year ? { year: m.year } : {}),
  ...(m.season ? { season: m.season } : {}),
});
