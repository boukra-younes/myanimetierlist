// Episode scores from MyAnimeList, read in the browser through Jikan (it does not answer this app's server).
// MyAnimeList scores each episode from 1 to 5 in its episode polls; they are shown doubled, out of 10.
// The server says which entries are seasons of the same series and gives AniList's season scores.
import { cached } from './cache.js';

const JIKAN = 'https://api.jikan.moe/v4';
const WEEK = 7 * 24 * 3600 * 1000;
const round1 = (n) => Math.round(n * 10) / 10;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Jikan allows about 3 requests a second: one at a time, a little apart, and once more after a "too many".
let queue = Promise.resolve();
function jikan(path) {
  const turn = queue.then(async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await fetch(`${JIKAN}${path}`);
      await wait(400);
      if (res.status === 429) { await wait(1200); continue; }
      if (!res.ok) throw new Error(`MyAnimeList answered ${res.status}`);
      return res.json();
    }
    throw new Error('MyAnimeList is busy');
  });
  queue = turn.catch(() => {});
  return turn;
}

/** One MyAnimeList entry: { title, score, episodes: [{ n, title, score }] }, kept a week. */
export const readEntry = (malId) => cached(`jikan-ep1:${malId}`, WEEK, async () => {
  const about = (await jikan(`/anime/${malId}`))?.data ?? {};
  const episodes = [];
  for (let page = 1; page <= 30; page++) {
    const body = await jikan(`/anime/${malId}/episodes?page=${page}`);
    for (const e of body?.data ?? []) {
      if (Number.isInteger(e?.mal_id)) episodes.push({ n: e.mal_id, title: e.title || null, score: typeof e.score === 'number' && e.score > 0 ? e.score : null });
    }
    if (!body?.pagination?.has_next_page) break;
  }
  return { title: about.title_english || about.title || null, score: typeof about.score === 'number' ? about.score : null, episodes };
});

/** The answer the chart reads: one column per entry with episodes, numbered in order. */
export function build(series, read, pending) {
  const seasons = [];
  const episodes = [];
  for (const id of series.entries) {
    const entry = read.get(id);
    if (!entry?.episodes.length) continue;
    const season = seasons.length + 1;
    const anilist = series.anilist?.[id];
    seasons.push({ season, mal_id: id, title: entry.title, mal: entry.score, anilist: anilist ? round1(anilist / 10) : null });
    // [season, episode, score out of 10 or null, 0, title, MAL id]
    for (const e of entry.episodes) episodes.push([season, e.n, e.score ? round1(e.score * 2) : null, 0, e.title, id]);
  }
  const mine = seasons.find((s) => s.mal_id === series.malId);
  return { found: episodes.length > 0, malId: series.malId, season: mine?.season ?? null, seasons, episodes, ...(pending && { partial: true }) };
}

/** The series of one show, from this app's server: { malId, entries: [MAL ids in order], anilist: { id: score out of 100 } }. */
// An answer without a season list (an older server answer still cached on the way) counts as the show alone.
const getSeries = (id) => cached(`series2:${id}`, (v) => (v?.guessed ? 3600 * 1000 : WEEK), async () => {
  const res = await fetch(`/api/episodes?id=${encodeURIComponent(id)}&v=2`);
  const body = res.ok ? await res.json().catch(() => ({})) : {};
  const listed = Array.isArray(body.entries) && body.entries.includes(Number(id));
  return { malId: Number(id), entries: listed ? body.entries : [Number(id)], ...(!listed && { guessed: true }), anilist: body.anilist && typeof body.anilist === 'object' ? body.anilist : {} };
});

/**
 * Episode scores of the series a show belongs to. `onUpdate` gets the answer each time a season arrives
 * (the asked show first); the promise ends with the whole answer. A season MyAnimeList did not give is left out.
 */
export async function getEpisodeRatings(id, onUpdate) {
  const series = await getSeries(id);
  const read = new Map();
  const order = [Number(id), ...series.entries.filter((m) => m !== Number(id))];
  let failed = null;
  for (let i = 0; i < order.length; i++) {
    try { read.set(order[i], await readEntry(order[i])); } catch (e) { failed ??= e; }
    onUpdate?.(build(series, read, i < order.length - 1));
  }
  const answer = build(series, read, false);
  if (!answer.found && failed) throw new Error('MyAnimeList could not be reached just now. Try again in a minute.');
  return answer;
}
