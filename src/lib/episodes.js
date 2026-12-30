// IMDb's episode ratings in MyAnimeList's seasons (see server/episodes.js), and which episodes the person has already seen (for
// hiding spoilers).

const UNNAMED = /^(?:episode|ep\.?)\s*#?\d/i;

/**
 * The answer of /api/episodes made ready for showing: { seasons, groups, extras }.
 * A season: { x: its place, id, no, part, name, also, label: "Season 3 Part 2", short: "S3 P2", aside: it is no season of the series,
 * episodes: [{ x, n, rating, votes, title, imdb }] or null (IMDb has no ratings for it) }. A group is a season with all its parts. An
 * extra is a special or OVA: { id, name, after: the season it follows, episodes }. `from`: the IMDb title of one that has its own.
 */
export function readSeries(data) {
  const episodesOf = (list, place) => list.map(([rating, votes, title, imdb], i) => ({ ...place, n: i + 1, rating, votes, title: title && !UNNAMED.test(title) ? title : null, imdb }));
  const seasons = (data?.seasons ?? []).map((s, x) => {
    const name = s.no ? null : s.name ?? s.title ?? 'Season';
    return {
      ...s, x, label: `${name ?? `Season ${s.no}`}${s.part ? ` Part ${s.part}` : ''}`, short: `${name ?? `S${s.no}`}${s.part ? ` P${s.part}` : ''}`,
      episodes: s.episodes && episodesOf(s.episodes, { x }),
    };
  });
  const groups = [];
  for (const s of seasons) {
    if (s.part > 1 && groups.length) groups.at(-1).parts.push(s);
    else groups.push({ no: s.no, name: s.no ? s.name : null, label: s.no ? `Season ${s.no}` : s.name ?? s.title ?? 'Season', parts: [s] });
  }
  const extras = (data?.extras ?? []).map((e, i) => ({ ...e, episodes: episodesOf(e.episodes, { extra: i }) }));
  return { seasons, groups, extras };
}

/** Which episode it is, in words: "Season 3 Part 2, episode 5". With one season there is no need to say which. */
export function whichEpisode({ seasons, extras }, e, short = false) {
  if (e.extra !== undefined) {
    const { name, episodes } = extras[e.extra];
    return `${name ?? 'Special'}${episodes.length > 1 ? `, episode ${e.n}` : ''}`;
  }
  if (seasons.length < 2) return short ? `E${e.n}` : `Episode ${e.n}`;
  return short ? `${seasons[e.x].short} · E${e.n}` : `${seasons[e.x].label}, episode ${e.n}`;
}

const STARTED = new Set(['watching', 'on_hold', 'dropped']);
/** How many episodes of an entry on the list have been watched. */
const watched = (item) => (!item?.status || item.status === 'plan_to_watch' ? 0 : STARTED.has(item.status) ? item.progress ?? 0 : Infinity);

/**
 * seen(episode): finished entries on the list (`items`) count to their last episode, started ones to the episode they are at, and
 * everything before the last of these counts as seen. `item` is the open show, which may not be on that list. A special that is not
 * on the list counts with the season it follows.
 */
export function seenTest({ seasons, extras }, item, items = {}) {
  const on = (id) => (id === null ? undefined : String(item?.id) === id ? item : items[id]);
  const done = seasons.map((s) => watched(on(s.id)));
  const last = seasons.findLastIndex((s) => { const i = on(s.id); return !s.aside && i?.status && i.status !== 'plan_to_watch'; });
  const all = (x) => x < last || done[x] >= (seasons[x].episodes?.length ?? Infinity);
  return (e) => {
    if (e.extra === undefined) return e.x < last || e.n <= done[e.x];
    const { id, after } = extras[e.extra];
    if (on(id)) return e.n <= watched(on(id));
    return after < 0 ? last >= 0 : all(after);
  };
}

/** The last episode seen of the open show, to mark "you are here", while it is still being watched. */
export function hereOf({ seasons }, item) {
  if (!item || !['watching', 'on_hold'].includes(item.status)) return null;
  return seasons.find((s) => s.id === String(item.id))?.episodes?.[(item.progress ?? 0) - 1] ?? null;
}

/** The average rating of some episodes, or null when none is rated. */
export function average(episodes) {
  const rated = episodes.filter((e) => e.rating);
  return rated.length ? rated.reduce((n, e) => n + e.rating, 0) / rated.length : null;
}
