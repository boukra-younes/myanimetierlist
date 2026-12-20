// Where a watched show stands, as the website's Watching (src/components/Watching.jsx): progress, the episode
// count (MyAnimeList, else AniList) and what airs next.
import { freshEpisodes } from '../../../src/lib/alerts.js';

export function standing(item, airing) {
  const episodes = item.episodes || airing?.episodes || 0;
  const progress = item.progress ?? 0;
  const next = airing?.next;
  const caughtUp = !!next && progress >= next.episode - 1;
  const done = !!episodes && progress >= episodes;
  return { episodes, progress, next, caughtUp, done, fresh: freshEpisodes(item, airing) };
}
