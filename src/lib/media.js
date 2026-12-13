// Turning API replies into the one shape the app uses. Anything a source didn't provide stays empty or null:
// nothing here ever fills a gap with a guess.

export const SEASONS = ["WINTER", "SPRING", "SUMMER", "FALL"];
export const SEASON_LABEL = { WINTER: "Winter", SPRING: "Spring", SUMMER: "Summer", FALL: "Fall" };
export const FORMAT_LABEL = { TV: "TV", TV_SHORT: "TV short", MOVIE: "Movie", SPECIAL: "Special", OVA: "OVA", ONA: "ONA", MUSIC: "Music" };
export const RELATION_LABEL = {
  PREQUEL: "Prequel", SEQUEL: "Sequel", PARENT: "Parent story", SIDE_STORY: "Side story", SPIN_OFF: "Spin-off",
  ALTERNATIVE: "Alternative version", SUMMARY: "Summary", CHARACTER: "Shared characters", OTHER: "Other",
  ADAPTATION: "Adaptation", SOURCE: "Source", COMPILATION: "Compilation", CONTAINS: "Contains",
};

export const seasonOf = (date = new Date()) => ({ season: SEASONS[Math.floor(date.getMonth() / 3)], year: date.getFullYear() });

export function shiftSeason({ season, year }, by) {
  const n = year * 4 + SEASONS.indexOf(season) + by;
  return { season: SEASONS[((n % 4) + 4) % 4], year: Math.floor(n / 4) };
}

/**
 * Release status exactly as AniList reports it. Nothing is inferred from dates or seasons: a show whose status
 * is unknown has kind null and gets no label.
 */
export const RELEASE = {
  RELEASING: { kind: "airing", label: "Airing now" },
  NOT_YET_RELEASED: { kind: "upcoming", label: "Upcoming" },
  FINISHED: { kind: "finished", label: "Finished airing" },
  CANCELLED: { kind: "other", label: "Cancelled" },
  HIATUS: { kind: "other", label: "On hiatus" },
};
export const releaseOf = (m) => RELEASE[m?.status] || { kind: null, label: "" };

/** Known start date as text; only the parts AniList actually has. */
export function startText(sd) {
  if (!sd?.year) return "";
  if (!sd.month) return String(sd.year);
  const name = new Date(Date.UTC(sd.year, sd.month - 1, sd.day || 1)).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", ...(sd.day ? { day: "numeric" } : {}), year: "numeric" });
  return name;
}

export const seasonText = (m) => [SEASON_LABEL[m.season], m.year].filter(Boolean).join(" ");

export const malUrl = (malId) => (malId ? `https://myanimelist.net/anime/${malId}` : null);

/** Watchlist / cache key: the MAL id when there is one (it is also the tier-list id), else the AniList id. */
export const mediaKey = (m) => (m.malId ? String(m.malId) : `al${m.alId}`);

const https = (u) => (typeof u === "string" && /^https:\/\//i.test(u) ? u : null);

/** AniList descriptions contain a little HTML. It is shown as plain text, never injected as markup. */
export function plainText(html) {
  if (!html) return "";
  const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "—", ndash: "–", hellip: "…" };
  return String(html)
    .replace(/<br\s*\/?>\s*/gi, "\n")
    .replace(/<\/p>\s*/gi, "\n\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, e) => {
      if (e[0] !== "#") return entities[e.toLowerCase()] ?? all;
      const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
    })
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** AniList "tags" are its themes. Spoilers, adult tags and weak matches are left out. */
export const themesOf = (tags) =>
  (tags || [])
    .filter((t) => t?.name && !t.isMediaSpoiler && !t.isGeneralSpoiler && !t.isAdult && (t.rank ?? 0) >= 60 &&
      !/^(Cast|Technical|Demographic)/.test(t.category || ""))
    .sort((a, b) => b.rank - a.rank)
    .slice(0, 10)
    .map((t) => t.name);

export function fromAniList(m) {
  if (!m) return null;
  const relations = (m.relations?.edges || [])
    .filter((e) => e?.node?.type === "ANIME")
    .map((e) => ({ ...fromAniList(e.node), relation: e.relationType }));
  const out = {
    alId: m.id ?? null,
    malId: m.idMal ?? null,
    title: m.title?.english || m.title?.romaji || m.title?.native || "",
    altTitles: [m.title?.romaji, m.title?.english, m.title?.native, ...(m.synonyms || [])].filter(Boolean),
    cover: https(m.coverImage?.large),
    year: m.seasonYear || m.startDate?.year || null,
    season: m.season || null,
    format: m.format || null,
    status: m.status || null,
    ...(m.startDate?.year ? { startDate: { year: m.startDate.year, month: m.startDate.month || null, day: m.startDate.day || null } } : {}),
    episodes: m.episodes || null,
    genres: m.genres || [],
    themes: themesOf(m.tags),
    alScore: m.averageScore || null,
    alPopularity: m.popularity || null,
    adult: !!m.isAdult,
    relations,
  };
  if (m.description !== undefined) out.synopsis = plainText(m.description);
  if (m.studios) out.studios = (m.studios.nodes || []).map((s) => s.name).filter(Boolean);
  if (m.siteUrl) out.url = https(m.siteUrl);
  if (m.nextAiringEpisode) out.nextEpisode = m.nextAiringEpisode;
  if (m.recommendations) {
    out.recommendations = (m.recommendations.nodes || [])
      .filter((n) => n?.mediaRecommendation)
      .map((n) => ({ rating: n.rating || 0, media: fromAniList(n.mediaRecommendation) }));
  }
  return out;
}

/** MAL's relation names in AniList's vocabulary. */
const MAL_RELATION = {
  sequel: "SEQUEL", prequel: "PREQUEL", side_story: "SIDE_STORY", parent_story: "PARENT", spin_off: "SPIN_OFF",
  alternative_version: "ALTERNATIVE", alternative_setting: "ALTERNATIVE", summary: "SUMMARY", full_story: "PARENT",
  character: "CHARACTER", other: "OTHER",
};

/** MAL relations first (they are what the MAL page shows), then anything only AniList knows about. */
export function mergeRelations(mal = [], al = []) {
  const byMal = new Map(al.filter((r) => r.malId).map((r) => [r.malId, r]));
  const out = mal.map((r) => ({ ...byMal.get(r.malId), malId: r.malId, title: byMal.get(r.malId)?.title || r.title, cover: r.cover || byMal.get(r.malId)?.cover || null, relation: MAL_RELATION[r.relation] || "OTHER" }));
  const seen = new Set(out.map((r) => r.malId));
  return [...out, ...al.filter((r) => !r.malId || !seen.has(r.malId))];
}

/** One record for the information panel. `al` and `mal` may each be missing; `local` is the saved list entry. */
export function combine({ al, mal, local }) {
  const title = mal?.title || al?.title || local?.title || "";
  const seen = new Set([title.toLowerCase()]);
  const altTitles = [...(mal?.altTitles || []), ...(al?.altTitles || []), local?.title].filter((t) => {
    const k = t?.toLowerCase();
    if (!k || seen.has(k) || k.startsWith("#")) return false;
    seen.add(k);
    return true;
  });
  const first = (...xs) => xs.find((x) => (Array.isArray(x) ? x.length : x)) ?? null;
  return {
    malId: mal?.malId || al?.malId || (local && /^\d+$/.test(local.id) ? +local.id : null),
    alId: al?.alId || null,
    title,
    altTitles,
    cover: first(al?.cover, mal?.cover, local?.img),
    synopsis: first(mal?.synopsis, al?.synopsis),
    synopsisSource: mal?.synopsis ? "MyAnimeList" : al?.synopsis ? "AniList" : null,
    genres: first(mal?.genres, al?.genres, local?.genres) || [],
    themes: al?.themes || [],
    year: first(mal?.year, al?.year, local?.year),
    season: first(mal?.season, al?.season),
    format: al?.format || null,
    status: al?.status || null,
    studios: first(al?.studios, mal?.studios) || [],
    episodes: first(mal?.episodes, al?.episodes),
    malScore: mal?.score || null,
    malRank: mal?.popularityRank || null,
    malMembers: mal?.members || local?.members || null,
    alScore: al?.alScore || null,
    alPopularity: al?.alPopularity || local?.alPopularity || null,
    url: al?.url || null,
    relations: mergeRelations(mal?.relations, al?.relations),
  };
}
