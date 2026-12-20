// Statistics that need more than the list itself: how long things take (episode lengths come from the
// shared card database), how the person's scores compare with the crowd, and what happened when.
// Everything here is pure. Nothing is guessed: a show without a known length adds no time, and the page says
// how many shows the time is based on.
import { decadeOf } from './stats.js';

export const MIN_SCORED = 3; // shows needed before an average says anything about a genre, studio or format
export const COMMUNITY_MIN = 8; // shows with both scores before the crowd comparison is shown
export const BULK_ADD = 15; // more shows added on one day than this is an import, not a day of watching

export const SCOPES = [
  ['all', 'Everything'], ['watched', 'Started'], ['completed', 'Completed'], ['watching', 'Watching'],
  ['on_hold', 'On-Hold'], ['dropped', 'Dropped'], ['plan_to_watch', 'Plan to Watch'],
];
export const inScope = (item, scope) => (scope === 'all' ? true : scope === 'watched' ? item.status !== 'plan_to_watch' : item.status === scope);

const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const mean = (xs) => (xs.length ? sum(xs) / xs.length : null);

/** Items with whatever the card database knows added where the list has nothing. */
export function enrich(items, cards) {
  return items.map((i) => {
    const c = cards?.get(i.id);
    return {
      ...i,
      genres: i.genres?.length ? i.genres : c?.genres ?? [],
      year: i.year ?? c?.year, studio: i.studio ?? c?.studio, format: i.format ?? c?.format,
      episodes: i.episodes ?? c?.episodes,
      duration: c?.duration > 0 ? c.duration : null,
      community: c?.anilistScore > 0 ? c.anilistScore : null, // 0..100
      popularity: i.alPopularity ?? c?.alPopularity ?? null,
    };
  });
}

/** Episodes seen: all of them for a completed show, what is counted for the others. */
export function watchedEpisodes(i) {
  if (i.status === 'plan_to_watch') return 0;
  const progress = i.progress ?? 0;
  if (i.status === 'completed') return i.episodes ?? progress;
  return i.episodes ? Math.min(progress, i.episodes) : progress;
}

/** Minutes of watching, or null when the length of an episode or the count is not known. */
export function watchedMinutes(i) {
  const eps = watchedEpisodes(i);
  if (!eps) return 0;
  return i.duration ? eps * i.duration : null;
}

/** Minutes still to watch: all of a planned show, the rest of one in progress. null when not known. */
export function leftMinutes(i) {
  if (i.status === 'completed' || i.status === 'dropped') return 0;
  const total = i.episodes;
  if (!total || !i.duration) return null;
  return Math.max(0, total - (i.status === 'plan_to_watch' ? 0 : i.progress ?? 0)) * i.duration;
}

/** Whole days and hours of a number of minutes. */
export function span(minutes) {
  const m = Math.round(minutes);
  return { days: Math.floor(m / 1440), hours: Math.floor((m % 1440) / 60), minutes: m % 60, total: m };
}

export function scoreStats(items) {
  const scores = items.map((i) => i.score).filter((s) => s > 0).sort((a, b) => a - b);
  if (!scores.length) return { count: 0, average: null, median: null, modes: [], deviation: null, harshest: null };
  const average = mean(scores);
  const mid = Math.floor(scores.length / 2);
  const median = scores.length % 2 ? scores[mid] : (scores[mid - 1] + scores[mid]) / 2;
  const tally = new Map();
  for (const s of scores) tally.set(s, (tally.get(s) ?? 0) + 1);
  const top = Math.max(...tally.values());
  return {
    count: scores.length, average, median,
    modes: [...tally].filter(([, n]) => n === top).map(([s]) => s).sort((a, b) => b - a), // a tie lists every score
    deviation: Math.sqrt(mean(scores.map((s) => (s - average) ** 2))),
  };
}

/** The person's scores next to AniList's average (0..100, shown here out of 10). */
export function community(items) {
  const pairs = items.filter((i) => i.score > 0 && i.community).map((i) => ({ item: i, crowd: i.community / 10, diff: i.score - i.community / 10 }));
  if (pairs.length < COMMUNITY_MIN) return { count: pairs.length, ready: false, pairs };
  const mine = pairs.map((p) => p.item.score);
  const crowd = pairs.map((p) => p.crowd);
  const mm = mean(mine), mc = mean(crowd);
  const sx = Math.sqrt(sum(mine.map((v) => (v - mm) ** 2))), sy = Math.sqrt(sum(crowd.map((v) => (v - mc) ** 2)));
  const agreement = sx && sy ? sum(pairs.map((p) => (p.item.score - mm) * (p.crowd - mc))) / (sx * sy) : null;
  const byDiff = [...pairs].sort((a, b) => b.diff - a.diff || a.item.title.localeCompare(b.item.title));
  return {
    count: pairs.length, ready: true, pairs, average: mean(pairs.map((p) => p.diff)), agreement,
    lovedMore: byDiff.filter((p) => p.diff >= 2).slice(0, 5),
    lovedLess: [...byDiff].reverse().filter((p) => p.diff <= -2).slice(0, 5),
  };
}

const DIMENSIONS = {
  genre: (i) => i.genres ?? [], studio: (i) => i.studio, format: (i) => i.format,
  decade: (i) => decadeOf(i), year: (i) => i.year,
};
export const METRICS = [['count', 'Shows'], ['score', 'Average score'], ['time', 'Watch time']];

/** Rows for one dimension: { key, count, scored, average, minutes } for every value, unsorted. */
export function groups(items, dimension) {
  const pick = DIMENSIONS[dimension];
  const map = new Map();
  for (const item of items) {
    for (const key of [pick(item)].flat()) {
      if (key === undefined || key === null || key === '') continue;
      const g = map.get(key) ?? { key, count: 0, scores: [], minutes: 0 };
      g.count += 1;
      if (item.score > 0) g.scores.push(item.score);
      g.minutes += watchedMinutes(item) ?? 0;
      map.set(key, g);
    }
  }
  return [...map.values()].map((g) => ({ key: g.key, count: g.count, scored: g.scores.length, average: mean(g.scores), minutes: g.minutes }));
}

/** The rows of `groups` ready to draw for one measure: sorted, and for scores only where there are enough of them. */
export function breakdown(items, dimension, metric) {
  const all = groups(items, dimension);
  const minScored = dimension === 'year' ? 2 : MIN_SCORED;
  const rows = metric === 'score' ? all.filter((g) => g.scored >= minScored) : metric === 'time' ? all.filter((g) => g.minutes > 0) : all;
  const value = (g) => (metric === 'score' ? g.average : metric === 'time' ? g.minutes : g.count);
  const sorted = rows.map((g) => ({ ...g, value: value(g) }));
  return dimension === 'decade' || dimension === 'year'
    ? sorted.sort((a, b) => a.key - b.key)
    : sorted.sort((a, b) => b.value - a.value || b.count - a.count || String(a.key).localeCompare(String(b.key)));
}

/** Genres that often come together, from the most common pair down. */
export function genrePairs(items, min = 3) {
  const map = new Map();
  for (const item of items) {
    const g = [...new Set(item.genres ?? [])].sort();
    for (let a = 0; a < g.length; a++) for (let b = a + 1; b < g.length; b++) map.set(`${g[a]}|${g[b]}`, (map.get(`${g[a]}|${g[b]}`) ?? 0) + 1);
  }
  return [...map].filter(([, n]) => n >= min).map(([pair, count]) => ({ pair: pair.split('|'), count }))
    .sort((a, b) => b.count - a.count || a.pair.join().localeCompare(b.pair.join())).slice(0, 8);
}

/** Where shows are dropped most: of the shows started and either finished or dropped. */
export function dropRates(items, dimension, minStarted = 4) {
  const stopped = items.filter((i) => i.status === 'completed' || i.status === 'dropped');
  return groups(stopped, dimension)
    .map((g) => ({ key: g.key, started: g.count, dropped: stopped.filter((i) => i.status === 'dropped' && [DIMENSIONS[dimension](i)].flat().includes(g.key)).length }))
    .filter((g) => g.started >= minStarted && g.dropped > 0)
    .map((g) => ({ ...g, rate: g.dropped / g.started }))
    .sort((a, b) => b.rate - a.rate || b.started - a.started).slice(0, 6);
}

/** Shows per release year, every year between the first and the last, with the average score. */
export function yearSeries(items) {
  const years = items.map((i) => i.year).filter(Number.isFinite);
  if (!years.length) return [];
  const rows = groups(items, 'year');
  const by = new Map(rows.map((r) => [r.key, r]));
  const out = [];
  for (let y = Math.min(...years); y <= Math.max(...years); y++) out.push({ year: y, count: by.get(y)?.count ?? 0, average: by.get(y)?.average ?? null });
  return out;
}

const minutesOrNull = (list) => list.map((i) => ({ item: i, minutes: watchedMinutes(i) })).filter((x) => x.minutes);

export function rankings(items) {
  const scored = items.filter((i) => i.score > 0);
  const byScore = (a, b) => b.score - a.score || (b.community ?? 0) - (a.community ?? 0) || a.title.localeCompare(b.title);
  const timed = minutesOrNull(items.filter((i) => i.status !== 'plan_to_watch'));
  const popular = items.map((i) => i.popularity).filter(Boolean).sort((a, b) => a - b);
  const cutoff = popular.length >= 12 ? popular[Math.floor(popular.length / 3)] : null;
  const dated = items.filter((i) => Number.isFinite(i.year));
  return {
    best: [...scored].sort(byScore).slice(0, 10),
    worst: [...scored].sort((a, b) => a.score - b.score || a.title.localeCompare(b.title)).slice(0, 5),
    longest: [...timed].sort((a, b) => b.minutes - a.minutes).slice(0, 5),
    shortest: minutesOrNull(items.filter((i) => i.status === 'completed')).sort((a, b) => a.minutes - b.minutes).slice(0, 5),
    oldest: [...dated].sort((a, b) => a.year - b.year || a.title.localeCompare(b.title)).slice(0, 3),
    newest: [...dated].sort((a, b) => b.year - a.year || a.title.localeCompare(b.title)).slice(0, 3),
    gems: cutoff ? scored.filter((i) => i.score >= 8 && i.popularity && i.popularity <= cutoff).sort((a, b) => b.score - a.score || a.popularity - b.popularity).slice(0, 5) : [],
  };
}

/** Time, episodes and what is waiting, over the items given (already narrowed to the scope wanted). */
export function overview(items, saved = []) {
  const count = (status) => items.filter((i) => i.status === status).length;
  const episodes = sum(items.map(watchedEpisodes));
  const started = items.filter((i) => watchedEpisodes(i) > 0);
  const known = started.filter((i) => watchedMinutes(i) !== null);
  const minutes = sum(known.map(watchedMinutes));
  const open = items.filter((i) => i.status === 'plan_to_watch' || i.status === 'watching' || i.status === 'on_hold');
  const left = open.map(leftMinutes);
  // Saved for later without being on the list: a title only, so their length comes from the cards given.
  const savedLeft = saved.map(leftMinutes);
  const completed = count('completed'), dropped = count('dropped');
  return {
    total: items.length, shows: items.length + saved.length, completed, dropped, watching: count('watching'), onHold: count('on_hold'), planned: count('plan_to_watch') + saved.length,
    episodes, minutes, timeKnown: known.length, timeOf: started.length,
    backlog: { minutes: sum(left.filter((m) => m !== null)) + sum(savedLeft.filter((m) => m !== null)), unknown: left.filter((m) => m === null).length + savedLeft.filter((m) => m === null).length, shows: open.length + saved.length },
    finishRate: completed + dropped ? completed / (completed + dropped) : null,
  };
}

export const dayKey = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const monthKey = (t) => dayKey(t).slice(0, 7);

/**
 * What happened when, from the list's activity log and the dates shows were added. Days on which many shows came in
 * at once are imports and are left out, so a first sync does not look like a day of watching.
 */
export function activity(list, now = Date.now()) {
  const events = (list.activity ?? []).filter((e) => Number.isFinite(e.t) && e.t <= now && (e.k === 'r' || e.k === 'e'));
  const added = Object.values(list.items).map((i) => i.addedAt).filter((t) => Number.isFinite(t) && t <= now);
  const addsPerDay = new Map();
  for (const t of added) addsPerDay.set(dayKey(t), (addsPerDay.get(dayKey(t)) ?? 0) + 1);
  const bulkDays = new Set([...addsPerDay].filter(([, n]) => n > BULK_ADD).map(([d]) => d));
  const adds = added.filter((t) => !bulkDays.has(dayKey(t)));
  const stamps = [...events.map((e) => e.t), ...adds];

  const days = new Map();
  for (const t of stamps) days.set(dayKey(t), (days.get(dayKey(t)) ?? 0) + 1);
  const months = new Map();
  for (const t of adds) { const k = monthKey(t); months.set(k, { ...(months.get(k) ?? { added: 0, episodes: 0 }), added: (months.get(k)?.added ?? 0) + 1 }); }
  for (const e of events) if (e.k === 'e') { const k = monthKey(e.t); const m = months.get(k) ?? { added: 0, episodes: 0 }; months.set(k, { ...m, episodes: m.episodes + (e.n ?? 0) }); }
  const weekdays = Array(7).fill(0);
  const hours = Array(24).fill(0);
  for (const t of stamps) { const d = new Date(t); weekdays[(d.getDay() + 6) % 7] += 1; hours[d.getHours()] += 1; }

  // Streaks of days in a row with something done; a streak is still alive if yesterday had something.
  const sorted = [...days.keys()].sort();
  const oneDay = 86400000;
  const next = (k) => dayKey(new Date(`${k}T12:00:00`).getTime() + oneDay);
  let longest = 0, run = 0, prev = null;
  for (const k of sorted) { run = prev && next(prev) === k ? run + 1 : 1; longest = Math.max(longest, run); prev = k; }
  let current = 0;
  for (let k = days.has(dayKey(now)) ? dayKey(now) : dayKey(now - oneDay); days.has(k); k = dayKey(new Date(`${k}T12:00:00`).getTime() - oneDay)) current += 1;
  const busiest = [...days].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0] ?? null;

  return {
    dated: stamps.length, bulkShows: added.length - adds.length, undated: Object.values(list.items).filter((i) => !i.addedAt).length,
    days, months: [...months].sort((a, b) => a[0].localeCompare(b[0])).map(([key, v]) => ({ key, ...v })),
    weekdays, hours, longest, current, busiest: busiest && { day: busiest[0], count: busiest[1] }, activeDays: days.size,
  };
}

/** The last `weeks` weeks as columns of seven days (Monday first), each day { day, count, level 0..4 }. */
export function heatmap(days, now = Date.now(), weeks = 53) {
  const today = new Date(now);
  const offset = (today.getDay() + 6) % 7; // Monday = 0
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset - (weeks - 1) * 7, 12);
  const counts = [...days.values()].filter(Boolean).sort((a, b) => a - b);
  // A day's level is where its count stands among the days that had anything (ties count half).
  const level = (n) => {
    if (!n) return 0;
    const p = (counts.filter((c) => c < n).length + counts.filter((c) => c === n).length / 2) / counts.length;
    return p < 0.25 ? 1 : p < 0.5 ? 2 : p < 0.75 ? 3 : 4;
  };
  return Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, d) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + d, 12);
    const key = dayKey(date.getTime());
    const future = date.getTime() > now + 86400000 / 2 && key !== dayKey(now);
    const count = days.get(key) ?? 0;
    return { day: key, count, level: level(count), future };
  }));
}

/** A paragraph a person can paste: the numbers worth sharing. */
export function summaryText(name, o, s, scopeLabel) {
  const t = span(o.minutes);
  return [
    `${name} — ${o.total} anime (${scopeLabel})`,
    o.minutes ? `Watch time: ${t.days ? `${t.days}d ` : ''}${t.hours}h across ${o.episodes} episodes` : `${o.episodes} episodes watched`,
    s.average ? `Average score ${s.average.toFixed(1)} (median ${s.median})` : null,
    o.finishRate !== null ? `Finished ${Math.round(o.finishRate * 100)}% of the shows I stopped` : null,
    o.backlog.minutes ? `Backlog: ${o.backlog.shows} shows, ${span(o.backlog.minutes).days}d ${span(o.backlog.minutes).hours}h` : null,
  ].filter(Boolean).join('\n');
}

/** "45m", "9h 12m", "34d 5h": minutes written for people. */
export function duration(minutes) {
  const { days, hours, minutes: m } = span(minutes);
  if (days) return `${days}d ${hours}h`;
  if (hours) return `${hours}h ${m}m`;
  return `${m}m`;
}

/** Per tier, over the items given: how many, the average score and the watch time. */
export function tierStats(list, items) {
  const here = new Map(items.map((i) => [i.id, i]));
  return list.tiers.map((t) => {
    const inTier = t.items.map((id) => here.get(id)).filter(Boolean);
    const scores = inTier.map((i) => i.score).filter((s) => s > 0);
    return { id: t.id, name: t.name, color: t.color, count: inTier.length, scored: scores.length, average: mean(scores), minutes: sum(inTier.map((i) => watchedMinutes(i) ?? 0)) };
  });
}

/** What is left to watch: minutes per status, and the shortest and longest shows still ahead. */
export function queue(items) {
  const ahead = items.filter((i) => ['plan_to_watch', 'watching', 'on_hold'].includes(i.status))
    .map((i) => ({ item: i, minutes: leftMinutes(i) }));
  const known = ahead.filter((a) => a.minutes);
  const byStatus = ['watching', 'on_hold', 'plan_to_watch'].map((key) => {
    const rows = ahead.filter((a) => a.item.status === key);
    return { key, count: rows.length, minutes: sum(rows.map((a) => a.minutes ?? 0)), unknown: rows.filter((a) => a.minutes === null).length };
  });
  const planned = known.filter((a) => a.item.status === 'plan_to_watch');
  return {
    byStatus,
    quick: [...planned].sort((a, b) => a.minutes - b.minutes || a.item.title.localeCompare(b.item.title)).slice(0, 5),
    long: [...planned].sort((a, b) => b.minutes - a.minutes || a.item.title.localeCompare(b.item.title)).slice(0, 5),
    nearlyDone: known.filter((a) => a.item.status === 'watching').sort((a, b) => a.minutes - b.minutes).slice(0, 5),
  };
}

/** Watch time per status, for the time bar. */
export function timeByStatus(items) {
  return ['completed', 'watching', 'on_hold', 'dropped'].map((key) => ({
    key, minutes: sum(items.filter((i) => i.status === key).map((i) => watchedMinutes(i) ?? 0)),
  }));
}
