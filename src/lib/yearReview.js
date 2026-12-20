// Year in review: what was finished, watched and moved in one calendar year, from the watch dates
// (MyAnimeList or AniList) and the list's own activity log.
import { tierOfMap } from './filters.js';

const yearOf = (t) => new Date(t).getFullYear();
const top = (counts) => [...counts].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))[0] ?? null;

/** When a show was finished: its finish date, else the last episode logged here for a completed show. */
function finishedAt(item, lastEpisode) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(item.finished ?? '')) return Date.parse(`${item.finished}T12:00:00`);
  if (/^\d{4}(-\d{2})?$/.test(item.finished ?? '')) return Date.parse(`${item.finished.length === 4 ? `${item.finished}-12` : item.finished}-15T12:00:00`);
  return item.status === 'completed' ? lastEpisode.get(item.id) ?? null : null;
}

/** Years that have anything to show, newest first. */
export function reviewYears(items, list, now = Date.now()) {
  const lastEpisode = lastEpisodes(list);
  const years = new Set([yearOf(now)]);
  for (const i of items) { const t = finishedAt(i, lastEpisode); if (t) years.add(yearOf(t)); }
  for (const e of list.activity ?? []) if (Number.isFinite(e.t)) years.add(yearOf(e.t));
  return [...years].filter((y) => y >= 1990 && y <= yearOf(now)).sort((a, b) => b - a);
}

function lastEpisodes(list) {
  const out = new Map();
  for (const e of list.activity ?? []) if (e.k === 'e' && Number.isFinite(e.t)) out.set(String(e.id), Math.max(out.get(String(e.id)) ?? 0, e.t));
  return out;
}

/** `items`: the list's shows with genres, studio, episodes and duration filled in. */
export function yearReview(items, list, year) {
  const byId = new Map(items.map((i) => [String(i.id), i]));
  const lastEpisode = lastEpisodes(list);
  const tierOf = tierOfMap(list);
  const tierRank = new Map(list.tiers.map((t, n) => [t.id, n]));
  const inYear = (t) => Number.isFinite(t) && yearOf(t) === year;

  const finished = items.map((i) => ({ item: i, at: finishedAt(i, lastEpisode) })).filter((r) => inYear(r.at)).sort((a, b) => a.at - b.at);
  const started = items.filter((i) => /^\d{4}/.test(i.started ?? '') && Number(i.started.slice(0, 4)) === year);
  const events = (list.activity ?? []).filter((e) => inYear(e.t));

  // Episodes: those logged here this year, else (for finished shows with nothing logged) the whole show.
  const logged = new Map();
  for (const e of events) if (e.k === 'e') logged.set(String(e.id), (logged.get(String(e.id)) ?? 0) + e.n);
  for (const { item } of finished) if (!logged.has(String(item.id)) && item.episodes > 0) logged.set(String(item.id), item.episodes);
  let episodes = 0, minutes = 0;
  for (const [id, n] of logged) {
    episodes += n;
    const d = byId.get(id)?.duration;
    if (d > 0) minutes += n * d;
  }

  const months = Array.from({ length: 12 }, (_, m) => ({ key: String(m + 1).padStart(2, '0'), label: new Date(2000, m, 1).toLocaleString('en', { month: 'short' }), value: 0 }));
  for (const { at } of finished) months[new Date(at).getMonth()].value += 1;
  const busiest = months.reduce((a, b) => (b.value > a.value ? b : a), months[0]);

  const watched = finished.map((r) => r.item);
  const scores = watched.map((i) => i.score).filter((s) => s > 0);
  const genres = new Map(), studios = new Map();
  for (const i of watched) {
    for (const g of i.genres ?? []) genres.set(g, (genres.get(g) ?? 0) + 1);
    if (i.studio) studios.set(i.studio, (studios.get(i.studio) ?? 0) + 1);
  }

  // Best of the year: highest tier first, then score, then finished earlier.
  const rank = (i) => tierRank.get(tierOf.get(String(i.id))?.id) ?? 99;
  const best = [...watched].sort((a, b) => rank(a) - rank(b) || (b.score ?? 0) - (a.score ?? 0)).slice(0, 5)
    .map((i) => ({ item: i, tier: tierOf.get(String(i.id)) ?? null }));

  const moves = new Map();
  for (const e of events) if (e.k === 'r' && byId.has(String(e.id))) moves.set(String(e.id), (moves.get(String(e.id)) ?? 0) + 1);
  const moved = top(moves);

  return {
    year,
    finished: watched.length,
    started: started.length,
    episodes,
    minutes,
    mean: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null,
    scored: scores.length,
    genre: top(genres),
    studio: top(studios),
    months,
    busiest: busiest.value ? busiest : null,
    best,
    first: finished[0]?.item ?? null,
    last: finished.at(-1)?.item ?? null,
    moved: moved && moved[1] > 1 ? { item: byId.get(moved[0]), times: moved[1] } : null,
    dropped: items.filter((i) => i.status === 'dropped' && inYear(lastEpisode.get(String(i.id)))).length,
  };
}
