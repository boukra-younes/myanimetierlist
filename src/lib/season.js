export const SEASONS = ['WINTER', 'SPRING', 'SUMMER', 'FALL'];
export const currentSeason = (date = new Date()) => ({ season: SEASONS[Math.floor(date.getMonth() / 3)], year: date.getFullYear() });
export function shiftSeason({ season, year }, by) {
  const n = year * 4 + SEASONS.indexOf(season) + by;
  return { season: SEASONS[((n % 4) + 4) % 4], year: Math.floor(n / 4) };
}

/** How much each genre is enjoyed, -1…1, from the scores in a list. Unscored shows count as a mild like. */
export function genreTaste(items) {
  const sum = new Map();
  for (const it of items) {
    if (it.status === 'plan_to_watch') continue;
    const liked = it.status === 'dropped' ? -4 : (it.score || 6) - 5.5;
    for (const g of it.genres ?? []) sum.set(g, (sum.get(g) ?? 0) + liked);
  }
  const top = Math.max(1, ...[...sum.values()].map(Math.abs));
  return new Map([...sum].map(([g, v]) => [g, v / top]));
}

/** 0–100, or null when there is nothing to judge by. */
export function tasteMatch(taste, genres = []) {
  const known = genres.filter((g) => taste.has(g));
  if (!known.length) return null;
  const average = known.reduce((n, g) => n + taste.get(g), 0) / genres.length;
  return Math.round(Math.max(0, Math.min(1, average)) * 100);
}

/** Shows by the local day of their next episode: seven days from today, then "Later". */
export function airingDays(shows, now = new Date()) {
  const start = new Date(now).setHours(0, 0, 0, 0);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(start);
    date.setDate(date.getDate() + i);
    return { key: i, label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : date.toLocaleDateString('en', { weekday: 'long' }), end: new Date(date).setDate(date.getDate() + 1), shows: [] };
  });
  days.push({ key: 7, label: 'Later', end: Infinity, shows: [] });
  for (const show of shows.filter((s) => s.next && s.next.at >= start).sort((a, b) => a.next.at - b.next.at)) {
    days.find((d) => show.next.at < d.end).shows.push(show);
  }
  return days.filter((d) => d.shows.length);
}

export function until(at, now = Date.now()) {
  const hours = Math.floor((at - now) / 3600000);
  if (at <= now) return 'aired';
  if (hours < 1) return 'within the hour';
  return hours < 24 ? `in ${hours}h` : `in ${Math.floor(hours / 24)}d ${hours % 24}h`;
}
