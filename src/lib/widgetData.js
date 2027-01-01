// What the phone widgets show, worked out from the lists. The page gives it to them while the app is open; when it is
// closed they ask the server (server/widgets.js), which makes the same from the saved account.
import { bingeOf, formatBinge } from './binge.js';
import { tidyQueue } from './queue.js';
import { duration, watchedEpisodes, watchedMinutes } from './watchStats.js';

export const LIMIT = { watching: 40, upnext: 25, tier: 12, discover: 20 };
const FORMATS = { TV: 'TV', TV_SHORT: 'TV short', MOVIE: 'Movie', SPECIAL: 'Special', OVA: 'OVA', ONA: 'ONA', MUSIC: 'Music' };
const card = (s) => ({ id: s.id, title: s.title, ...(s.img && { img: s.img }) });

/** The shows being watched, nearest to their end first, as on the Currently watching shelf. */
const watchingOf = (list) => Object.values(list.items).filter((i) => i.status === 'watching')
  .sort((a, b) => (b.progress ?? 0) / (b.episodes || 1e4) - (a.progress ?? 0) / (a.episodes || 1e4) || a.title.localeCompare(b.title));

/** The ids on the Up next widget: the queue, or without one what was saved last. Never a show already started. */
export function upNextOf({ list, watchlist, queue }) {
  const queued = tidyQueue(queue, watchlist, list.items);
  const ids = queued.length ? queued : tidyQueue(Object.values(watchlist).sort((a, b) => (b.at ?? 0) - (a.at ?? 0)).map((s) => s.id), watchlist, list.items);
  return { queued: queued.length > 0, ids: ids.slice(0, LIMIT.upnext), total: ids.length };
}

/** "TV · 2024 · 12 episodes · 4h 48m": what is known of it. */
function aboutOf(show, facts = {}) {
  const episodes = show.episodes ?? facts.episodes;
  const format = show.format ?? facts.format;
  const binge = bingeOf({ episodes, duration: facts.duration });
  return [FORMATS[format] ?? '', show.year ?? facts.year, episodes > 1 && `${episodes} episodes`, binge && formatBinge(binge.minutes)].filter(Boolean).join(' · ');
}

/**
 * Everything the widgets show. `airing`: { id: { episodes, next } }; `facts`: { id: { format, year, episodes, duration } };
 * `suggestions`: shows with a `why`. `rev`: the saved account this is made from; `unsaved`: it holds changes that are
 * not in there yet, so the widgets do not take an older copy from the server over it.
 */
export function snapshotOf({ list, watchlist, queue, user, airing = {}, facts = {}, suggestions = [], rev = 0, unsaved = false, now = Date.now() }) {
  const items = Object.values(list.items);
  const seen = items.filter((i) => i.status !== 'plan_to_watch');
  const scored = items.filter((i) => i.score > 0);
  const next = upNextOf({ list, watchlist, queue });
  const known = (id) => list.items[id] || watchlist[id];
  return {
    v: 1, at: now, rev, ...(unsaved && { unsaved }),
    account: user ? { id: String(user.id), mal: !!user.mal, ani: !!user.ani } : { id: '', mal: false, ani: false },
    watching: watchingOf(list).slice(0, LIMIT.watching).map((i) => {
      const airs = airing[i.id]?.next;
      return { ...card(i), progress: i.progress ?? 0, episodes: i.episodes || airing[i.id]?.episodes || 0, ...(airs && { next: { episode: airs.episode, at: airs.at } }) };
    }),
    queued: next.queued, planned: next.total,
    upnext: next.ids.map((id) => {
      const about = aboutOf(watchlist[id], facts[id]);
      return { ...card(watchlist[id]), ...(about && { about }) };
    }),
    tiers: { title: list.title, rows: list.tiers.map((t) => ({ name: t.name, color: t.color, count: t.items.length, items: t.items.slice(0, LIMIT.tier).filter((id) => list.items[id]).map((id) => card(list.items[id])) })) },
    discover: suggestions.filter((s) => !known(s.id)).slice(0, LIMIT.discover).map((s) => ({ ...card(s), why: s.why ?? '', about: [s.year, ...(s.genres ?? []).slice(0, 2)].filter(Boolean).join(' · ') })),
    stats: [
      ['Completed', String(items.filter((i) => i.status === 'completed').length)],
      ['Episodes', seen.reduce((n, i) => n + watchedEpisodes(i), 0).toLocaleString('en')],
      ['Watch time', duration(seen.reduce((n, i) => n + watchedMinutes(i), 0))],
      ['Avg. score', scored.length ? (scored.reduce((n, i) => n + i.score, 0) / scored.length).toFixed(1) : '–'],
    ].map(([label, value]) => ({ label, value })),
  };
}
