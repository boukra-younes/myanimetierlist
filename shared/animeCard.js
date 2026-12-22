// The small description of a show that lists, series and sequel views need. Used by the browser and the server,
// so what the database keeps is exactly what the app would have built itself. Heavy things (synopsis, tags,
// trailer, banner) are left out on purpose: they are only needed on a details page and change often.

// Unreleased and obscure shows often have no official English title, only an alternative name.
// Plain Latin text with an English word in it, so French or Spanish names are not picked.
export const englishName = (m) => m.title?.english
  || (m.synonyms ?? []).find((s) => /^[\x20-\x7e]+$/.test(s) && /\b(the|of|where|with|and|my|your)\b/i.test(s));

/** AniList fields a card is built from. */
export const CARD_FIELDS = 'idMal title{romaji english} synonyms coverImage{large} format status episodes duration seasonYear startDate{year} genres averageScore popularity studios(isMain:true){nodes{name}}';

/** AniList media -> card, or null when it has no MyAnimeList id. Unknown values are left out. */
export function toCard(m) {
  if (!m?.idMal) return null;
  const en = englishName(m);
  const card = {
    id: String(m.idMal),
    title: (en || m.title?.romaji || `#${m.idMal}`).slice(0, 200),
    altTitles: [en && m.title?.romaji, ...(m.synonyms ?? [])].filter((t) => typeof t === 'string' && t).slice(0, 3).map((t) => t.slice(0, 120)),
    genres: (m.genres ?? []).slice(0, 6),
  };
  const set = (key, value) => { if (value) card[key] = value; };
  const img = m.coverImage?.large;
  if (typeof img === 'string' && img.startsWith('https://') && img.length <= 300) card.img = img;
  set('format', m.format);
  set('episodes', m.episodes);
  card.duration = m.duration > 0 ? m.duration : null; // minutes per episode; always present, so a card saved before it existed is recognised
  set('airing', m.status);
  set('year', m.seasonYear ?? m.startDate?.year);
  set('anilistScore', m.averageScore);
  set('alPopularity', m.popularity);
  set('studio', m.studios?.nodes?.[0]?.name?.slice(0, 80));
  return card;
}

/**
 * AniList sometimes has one MyAnimeList entry in parts: "The Final Chapters" is 2 episodes on MyAnimeList, and
 * "Special 1" and "Special 2" on AniList, where only the first is linked. A finished show whose sequel has no
 * MyAnimeList id may be such a first part; MyAnimeList's episode count tells.
 */
export const maybeSplit = (m) => !!m?.idMal && m.status === 'FINISHED'
  && (m.relations?.edges ?? []).some((e) => e.relationType === 'SEQUEL' && e.node?.type === 'ANIME' && !e.node.idMal);

/** The card with MyAnimeList's episode count, where the two sites count differently. `whole`: it has been compared. */
export const countedCard = (card, facts) => ({
  ...card, ...(facts.episodes && facts.episodes !== card.episodes && { episodes: facts.episodes, duration: facts.duration ?? card.duration }), whole: true,
});

/** The show as MyAnimeList has it (`facts`: { title, episodes, duration }), when AniList's entry is only a part of it. */
export function mendSplit(show, facts) {
  if (!show || !(facts?.episodes > (show.episodes ?? Infinity))) return show;
  const title = facts.title || show.title;
  return {
    ...show, title, episodes: facts.episodes, ...(facts.duration && { duration: facts.duration }),
    altTitles: [...new Set([show.title, ...(show.altTitles ?? [])])].filter((t) => t !== title).slice(0, 10),
  };
}
