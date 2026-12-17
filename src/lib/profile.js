// What the profile page shows, worked out from the list, its history and the card database. All pure.
import { decadeOf } from './stats.js';
import { BULK_ADD, breakdown, dayKey, overview, scoreStats, watchedEpisodes, watchedMinutes } from './watchStats.js';
import { wrapped } from './wrapped.js';

const DAY = 86400000;

export const LEVELS = [[500, 'Living legend'], [250, 'Connoisseur'], [100, 'Veteran'], [50, 'Regular'], [10, 'Explorer'], [0, 'Newcomer']];

/** The title for a number of shows, and how far the next one is. */
export function level(count) {
  const i = LEVELS.findIndex(([n]) => count >= n);
  const [from, title] = LEVELS[i];
  const next = LEVELS[i - 1] ?? null;
  return { title, next: next ? next[1] : null, remaining: next ? next[0] - count : 0, progress: next ? (count - from) / (next[0] - from) : 1 };
}

/** Plain facts about taste, each with the Library filter that shows the shows behind it. */
export function tasteFacts(items, crowd = null) {
  const facts = [];
  const first = (dim, metric) => breakdown(items, dim, metric)[0];
  const add = (key, label, value, detail, filter) => facts.push({ key, label, value, detail, filter });
  const genre = first('genre', 'count');
  if (genre) add('genre', 'Most watched genre', genre.key, `${genre.count} shows`, { genre: genre.key });
  const bestGenre = first('genre', 'score');
  if (bestGenre && bestGenre.key !== genre?.key) add('best-genre', 'Highest-scored genre', bestGenre.key, `average ${bestGenre.average.toFixed(1)}`, { genre: bestGenre.key });
  const studio = first('studio', 'count');
  if (studio && studio.count >= 3) add('studio', 'Most watched studio', studio.key, `${studio.count} shows`, { studio: studio.key });
  const decade = [...breakdown(items, 'decade', 'count')].sort((a, b) => b.count - a.count || b.key - a.key)[0]; // the list is in time order
  if (decade) add('decade', 'Favourite era', `${decade.key}s`, `${decade.count} shows`, { decade: String(decade.key) });
  const formats = breakdown(items, 'format', 'count');
  const withFormat = formats.reduce((n, f) => n + f.count, 0);
  const tv = formats.find((f) => f.key === 'TV');
  const movies = formats.find((f) => f.key === 'Movie');
  if (withFormat >= 10) {
    if (tv && tv.count / withFormat >= 0.8) add('format', 'Format', 'Mostly series', `${Math.round((tv.count / withFormat) * 100)}% TV`, { format: 'TV' });
    else if (movies && movies.count / withFormat >= 0.25) add('format', 'Format', 'Movie lover', `${Math.round((movies.count / withFormat) * 100)}% movies`, { format: 'Movie' });
  }
  const s = scoreStats(items);
  if (s.count >= 10) {
    if (crowd?.ready && Math.abs(crowd.average) >= 0.5) add('style', 'Scoring style', crowd.average > 0 ? 'Generous' : 'Tough', `${crowd.average > 0 ? '+' : ''}${crowd.average.toFixed(1)} against AniList`);
    else if (crowd?.ready) add('style', 'Scoring style', 'In line with the crowd', `${crowd.average > 0 ? '+' : ''}${crowd.average.toFixed(1)} against AniList`);
    else add('style', 'Scoring style', s.average >= 7.5 ? 'Generous' : s.average <= 5.5 ? 'Tough' : 'Balanced', `average ${s.average.toFixed(1)}`);
  }
  const o = overview(items);
  if (o.completed + o.dropped >= 10) {
    if (o.finishRate >= 0.9) add('finish', 'Habit', 'Finisher', `${Math.round(o.finishRate * 100)}% of started shows finished`, { status: 'completed' });
    else if (o.finishRate <= 0.6) add('finish', 'Habit', 'Quick to drop', `${Math.round((1 - o.finishRate) * 100)}% of started shows dropped`, { status: 'dropped' });
  }
  return facts;
}

/** Shows being watched, the furthest along first. */
export function continueWatching(items, limit = 12) {
  return items.filter((i) => i.status === 'watching')
    .map((item) => {
      const progress = item.episodes ? Math.min(item.progress ?? 0, item.episodes) : item.progress ?? 0;
      return { item, progress, episodes: item.episodes ?? null, share: item.episodes ? Math.min(1, progress / item.episodes) : null };
    })
    .sort((a, b) => (b.share ?? -1) - (a.share ?? -1) || b.progress - a.progress || a.item.title.localeCompare(b.item.title))
    .slice(0, limit);
}

/** Shows marked as watching with nothing counted for a long time (the last episode seen, else when it was added). */
export function staleWatching(items, list, now = Date.now(), days = 60) {
  const last = new Map();
  for (const e of list.activity ?? []) if (e.k === 'e' && Number.isFinite(e.t)) last.set(e.id, Math.max(last.get(e.id) ?? 0, e.t));
  return items.filter((i) => i.status === 'watching').filter((i) => {
    const ref = last.get(i.id) ?? i.addedAt;
    return Number.isFinite(ref) && now - ref > days * DAY;
  });
}

/** The latest things done on this list, newest first. Shows added in a bulk import are not listed. */
export function recentActivity(list, now = Date.now(), limit = 12) {
  const tierName = new Map(list.tiers.map((t) => [t.id, t.name]));
  const rows = [];
  for (const e of list.activity ?? []) {
    const item = list.items[e.id];
    if (!item || !Number.isFinite(e.t) || e.t > now) continue;
    if (e.k === 'r') rows.push({ t: e.t, id: e.id, title: item.title, text: tierName.has(e.to) ? `Ranked in ${tierName.get(e.to)}` : 'Ranked' });
    else if (e.k === 'u') rows.push({ t: e.t, id: e.id, title: item.title, text: 'Taken off the board' });
    else if (e.k === 'e' && e.n > 0) rows.push({ t: e.t, id: e.id, title: item.title, text: `${e.n} ${e.n === 1 ? 'episode' : 'episodes'} watched` });
  }
  const perDay = new Map();
  const items = Object.values(list.items).filter((i) => Number.isFinite(i.addedAt) && i.addedAt <= now);
  for (const i of items) perDay.set(dayKey(i.addedAt), (perDay.get(dayKey(i.addedAt)) ?? 0) + 1);
  for (const i of items) if (perDay.get(dayKey(i.addedAt)) <= BULK_ADD) rows.push({ t: i.addedAt, id: i.id, title: i.title, text: 'Added to your list' });
  return rows.sort((a, b) => b.t - a.t).slice(0, limit);
}

export const GOALS = [['finish', 'Shows to finish'], ['episodes', 'Episodes to watch'], ['rank', 'Shows to rank']];

/** Goals saved for this year, or null: a goal from a past year is not carried over. */
export function parseGoals(text, year) {
  try {
    const g = JSON.parse(text);
    if (!g || g.year !== year) return null;
    const out = { year };
    for (const [k] of GOALS) if (Number.isInteger(g[k]) && g[k] > 0 && g[k] <= 99999) out[k] = g[k];
    return GOALS.some(([k]) => out[k]) ? out : null;
  } catch { return null; }
}

/** Progress of each goal this year, with the pace needed. Shows finished are those whose last episode was counted this year. */
export function goalProgress(list, goals, now = Date.now()) {
  if (!goals) return [];
  const year = new Date(now).getFullYear();
  const from = new Date(year, 0, 1).getTime();
  const end = new Date(year + 1, 0, 1).getTime();
  const w = wrapped(list, from, end - 1);
  const done = { finish: w.finished.length, episodes: w.episodes, rank: w.ranked };
  const elapsed = (now - from) / (end - from);
  const weeksLeft = Math.max(1, (end - now) / (7 * DAY));
  return GOALS.filter(([k]) => goals[k]).map(([key, label]) => {
    const target = goals[key], value = done[key];
    const expected = target * elapsed;
    const state = value >= target ? 'done' : value >= expected * 1.1 ? 'ahead' : value >= expected * 0.9 ? 'on pace' : 'behind';
    return {
      key, label, target, value, share: Math.min(1, value / target), state,
      projected: elapsed >= 0.05 ? Math.round(value / elapsed) : null,
      perWeek: value >= target ? 0 : Math.ceil(((target - value) / weeksLeft) * 10) / 10,
    };
  });
}

/** Records kept by the games, read through `read(key)` so this stays testable. Only those with a value are listed. */
export function gameRecords(read) {
  const num = (key) => Number(read(key)) || 0;
  let daily = 0, champions = 0;
  try { daily = Number(JSON.parse(read('daily'))?.best) || 0; } catch { /* nothing saved */ }
  try { const c = JSON.parse(read('champions')); champions = Array.isArray(c) ? c.length : 0; } catch { /* nothing saved */ }
  const guesses = ['title', 'studio', 'year', 'synopsis'].map((m) => num(`guess-best-${m}`));
  return {
    daily, champions, blind: num('blind-best'), higherLower: num('hl-best'), episodes: num('ep-best'), guess: Math.max(0, ...guesses),
  };
}

/**
 * Achievements with their progress. `ctx`: items (with card details), ranked, later, champions, records.
 * `earned` is have >= need.
 */
export function achievements(ctx) {
  const { items, ranked, later, records, active, listed = 0 } = ctx;
  const o = overview(items);
  const s = scoreStats(items);
  const distinct = (pick) => new Set(items.flatMap((i) => [pick(i)].flat()).filter((v) => v !== undefined && v !== null && v !== '')).size;
  const movies = items.filter((i) => i.format === 'MOVIE' && i.status === 'completed').length;
  const longest = Math.max(0, ...items.map((i) => (i.status === 'plan_to_watch' ? 0 : watchedEpisodes(i))));
  const hours = Math.floor(items.reduce((n, i) => n + (watchedMinutes(i) ?? 0), 0) / 60);
  const row = (group, name, how, have, need) => ({ group, name, how, have, need, earned: have >= need });
  return [
    row('Collection', 'First steps', 'Rank your first show', ranked, 1),
    row('Collection', 'Hundred club', 'Have 100 shows', items.length, 100),
    row('Collection', 'Collector', 'Have 250 shows', items.length, 250),
    row('Collection', 'Archivist', 'Have 500 shows', items.length, 500),
    row('Collection', 'Tier master', 'Rank 100 shows', ranked, 100),
    row('Collection', 'Curator', 'Put 10 shows in your own lists', listed, 10),
    row('Collection', 'Planner', 'Save 10 for later', later, 10),
    row('Rating', 'Critic', 'Score 50 shows', s.count, 50),
    row('Rating', 'Reviewer', 'Score 200 shows', s.count, 200),
    row('Rating', 'Full scale', 'Use every score from 1 to 10', new Set(items.map((i) => i.score).filter((n) => n >= 1)).size, 10),
    row('Watching', 'Finisher', 'Complete 50 shows', o.completed, 50),
    row('Watching', 'Completionist', 'Complete 200 shows', o.completed, 200),
    row('Watching', 'Marathoner', 'Watch 100 hours', hours, 100),
    row('Watching', 'Movie night', 'Finish 10 movies', movies, 10),
    row('Watching', 'Long haul', 'Watch a show of 100 episodes', longest, 100),
    row('Watching', 'Thousand episodes', 'Watch 1,000 episodes', o.episodes, 1000),
    row('Variety', 'All-rounder', 'Watch 12 genres', distinct((i) => i.genres ?? []), 12),
    row('Variety', 'Time traveller', 'Watch 4 decades', distinct(decadeOf), 4),
    row('Variety', 'Studio hopper', 'Watch 20 studios', distinct((i) => i.studio), 20),
    row('Habits', 'Week streak', '7 days in a row with something done', active?.longest ?? 0, 7),
    row('Habits', 'Month streak', '30 days in a row', active?.longest ?? 0, 30),
    row('Habits', 'Quarter streak', '90 days in a row', active?.longest ?? 0, 90),
    row('Play', 'Champion', 'Win a tournament', records.champions, 1),
    row('Play', 'Hall of champions', 'Win 5 tournaments', records.champions, 5),
    row('Play', 'Daily habit', 'A 7-day daily pick streak', records.daily, 7),
    row('Play', 'Daily devotion', 'A 30-day daily pick streak', records.daily, 30),
    row('Play', 'Higher or lower', 'A streak of 10', records.higherLower, 10),
  ];
}

/** The next goals within reach: not yet earned, the closest in share first. */
export const nextUp = (list, count = 3) => list.filter((a) => !a.earned).sort((a, b) => b.have / b.need - a.have / a.need).slice(0, count);

