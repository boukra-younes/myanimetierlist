// Statistics laid out the way AniList does: a ranking per genre, tag, studio, staff member or voice actor (how many
// shows, mean score, time watched), distributions, and what the dates on the list say.
import { watchedEpisodes, watchedMinutes } from './watchStats.js';

export const SORTS = [['count', 'Count'], ['time', 'Time watched'], ['score', 'Mean score']];
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

/**
 * One row per key: {key, name, img, note, count, scored, mean, minutes, items}. `keysOf(item)` gives
 * [{key, name, img?, note?}]. Mean score needs `minScored` scored shows; sorted by `sort`.
 */
export function rankRows(items, keysOf, sort = 'count', minScored = 2) {
  const map = new Map();
  for (const item of items) {
    const seen = new Set();
    for (const k of keysOf(item) ?? []) {
      if (k?.key === undefined || k.key === null || k.key === '' || seen.has(k.key)) continue;
      seen.add(k.key);
      const row = map.get(k.key) ?? { key: k.key, name: k.name ?? String(k.key), img: k.img, notes: new Map(), items: [], scores: [], minutes: 0 };
      row.items.push(item);
      if (item.score > 0) row.scores.push(item.score);
      row.minutes += watchedMinutes(item) ?? 0;
      if (k.note) row.notes.set(k.note, (row.notes.get(k.note) ?? 0) + 1);
      if (!row.img && k.img) row.img = k.img;
      map.set(k.key, row);
    }
  }
  const rows = [...map.values()].map((r) => ({
    key: r.key, name: r.name, img: r.img, count: r.items.length, scored: r.scores.length, mean: mean(r.scores), minutes: r.minutes,
    note: [...r.notes].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([n]) => n).join(', '),
    items: r.items.sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || String(a.title).localeCompare(String(b.title))),
  }));
  const value = (r) => (sort === 'score' ? (r.scored >= minScored ? r.mean : -1) : sort === 'time' ? r.minutes : r.count);
  return rows
    .filter((r) => sort !== 'score' || r.scored >= minScored)
    .sort((a, b) => value(b) - value(a) || b.count - a.count || String(a.name).localeCompare(String(b.name)));
}

// What each ranking groups by.
export const KEYS = {
  genre: (i) => (i.genres ?? []).map((g) => ({ key: g, name: g })),
  tag: (i, c) => (c?.tags ?? []).map(([t]) => ({ key: t, name: t })),
  studio: (i, c) => (c?.studios?.length ? c.studios.filter((s) => s.main).map((s) => ({ key: s.name, name: s.name })) : i.studio ? [{ key: i.studio, name: i.studio }] : []),
  staff: (i, c) => (c?.staff ?? []).map((s) => ({ key: s.id, name: s.name, img: s.img, note: s.roles[0] })),
  voice: (i, c) => (c?.characters ?? []).filter((ch) => ch.voice).map((ch) => ({ key: ch.voice.id, name: ch.voice.name, img: ch.voice.img, note: ch.name })),
};

/** The figures across the top of AniList's statistics. */
export function headline(items, saved = []) {
  const watched = items.filter((i) => i.status !== 'plan_to_watch');
  const scores = items.map((i) => i.score).filter((s) => s > 0);
  const m = mean(scores);
  let planned = 0;
  for (const i of [...items.filter((x) => x.status === 'plan_to_watch'), ...saved]) planned += (i.episodes ?? 0) * (i.duration ?? 0);
  return {
    total: items.length + saved.length,
    episodes: watched.reduce((n, i) => n + watchedEpisodes(i), 0),
    days: watched.reduce((n, i) => n + (watchedMinutes(i) ?? 0), 0) / 1440,
    daysPlanned: planned / 1440,
    mean: m, scored: scores.length,
    deviation: scores.length ? Math.sqrt(mean(scores.map((s) => (s - m) ** 2))) : null,
  };
}

export const EPISODE_BUCKETS = [[1, 1, '1'], [2, 6, '2-6'], [7, 16, '7-16'], [17, 28, '17-28'], [29, 55, '29-55'], [56, 100, '56-100'], [101, Infinity, '101+']];
/** How many shows have each length, by episode count. */
export function episodeCounts(items) {
  return EPISODE_BUCKETS.map(([lo, hi, label]) => {
    const inside = items.filter((i) => i.episodes >= lo && i.episodes <= hi);
    const scores = inside.map((i) => i.score).filter((s) => s > 0);
    return { key: label, label, count: inside.length, mean: mean(scores) };
  });
}

// ---- dates (when the person started and finished each show, from MyAnimeList or AniList) ----
const FULL = /^\d{4}-\d{2}-\d{2}$/;
const day = (text) => Date.UTC(...text.split('-').map((n, k) => Number(n) - (k === 1 ? 1 : 0)));
/** Days from start to finish, counting both: null without two full dates in order. */
export function daysToFinish(i) {
  if (!FULL.test(i.started ?? '') || !FULL.test(i.finished ?? '')) return null;
  const d = (day(i.finished) - day(i.started)) / 86400000;
  return d >= 0 ? d + 1 : null;
}

export function dated(items, now = new Date()) {
  const finished = items.filter((i) => i.finished && i.status === 'completed');
  const timed = items.map((i) => ({ item: i, days: daysToFinish(i) })).filter((r) => r.days !== null);
  const years = new Map();
  for (const i of finished) {
    const y = Number(i.finished.slice(0, 4));
    years.set(y, (years.get(y) ?? 0) + 1);
  }
  const yearRows = [...years].sort((a, b) => a[0] - b[0]).map(([y, n]) => ({ key: String(y), label: String(y), value: n }));
  const months = [];
  for (let k = 23; k >= 0; k--) {
    const d = new Date(Date.UTC(now.getFullYear(), now.getMonth() - k, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    months.push({ key, label: key.slice(2), value: finished.filter((i) => i.finished.startsWith(key)).length });
  }
  const startedMonths = months.map((m) => ({ ...m, value: items.filter((i) => i.started?.startsWith(m.key)).length }));
  const thisYear = String(now.getFullYear());
  const recent = [...finished].sort((a, b) => b.finished.localeCompare(a.finished)).slice(0, 15);
  const byDays = [...timed].sort((a, b) => a.days - b.days);
  return {
    withDates: items.filter((i) => i.started || i.finished).length,
    finished: finished.length,
    finishedThisYear: finished.filter((i) => i.finished.startsWith(thisYear)).length,
    averageDays: mean(timed.map((r) => r.days)),
    medianDays: byDays.length ? byDays[Math.floor(byDays.length / 2)].days : null,
    fastest: byDays.filter((r) => (r.item.episodes ?? 0) > 1).slice(0, 8),
    slowest: byDays.slice(-8).reverse(),
    years: yearRows, months, startedMonths, recent,
  };
}
