// Anime Wrapped from real recorded history only.
import { countBy, decadeOf } from './stats.js';
import { milestones } from './milestones.js';

export function wrapped(list, from, to) {
  const activity = list.activity ?? [];
  const items = Object.values(list.items);
  const inRange = (t) => t >= from && t <= to;
  const events = activity.filter((e) => inRange(e.t));
  const added = items.filter((i) => i.addedAt && inRange(i.addedAt));
  const moves = events.filter((e) => e.k === 'r');
  const episodeEvents = events.filter((e) => e.k === 'e');
  const touched = [...new Set([...added.map((i) => i.id), ...moves.map((e) => e.id), ...episodeEvents.map((e) => e.id)])].map((id) => list.items[id]).filter(Boolean);

  // Episode milestones dated inside the period (0 means the date is unknown).
  const reached = items.flatMap((i) => {
    if (!i.marks) return [];
    const labels = new Map(milestones(i.episodes, i.progress).map((m) => [String(m.at), m.label]));
    return Object.entries(i.marks).filter(([, t]) => t && inRange(t)).map(([at, t]) => ({ item: i, at: Number(at), t, label: labels.get(at) ?? `${at} episodes` }));
  }).sort((a, b) => b.t - a.t);
  const finished = reached.filter((m) => m.label === 'Finale');

  const stamps = [...added.map((i) => i.addedAt), ...moves.map((e) => e.t)];
  const day = (t) => new Date(t).toLocaleDateString('en-CA'); // local YYYY-MM-DD
  const byDay = countBy(stamps, day);
  const months = countBy(stamps, (t) => day(t).slice(0, 7)).sort((a, b) => a.key.localeCompare(b.key));
  const tierName = new Map(list.tiers.map((t) => [t.id, t.name]));
  const fullest = [...list.tiers].sort((a, b) => b.items.length - a.items.length)[0];

  let began = null;
  for (const t of [...activity.map((e) => e.t), ...items.map((i) => i.addedAt).filter(Boolean)]) if (began === null || t < began) began = t;

  return {
    began, undated: items.filter((i) => !i.addedAt).length, hasData: stamps.length + events.length + reached.length > 0,
    added: added.length, ranked: new Set(moves.map((e) => e.id)).size, moves: moves.length,
    episodes: episodeEvents.reduce((n, e) => n + e.n, 0),
    finished: finished.map((m) => m.item),
    milestones: reached,
    studios: countBy(touched, (i) => i.studio).slice(0, 5),
    months, busiest: byDay[0] ?? null,
    tierUse: countBy(moves, (e) => tierName.get(e.to)),
    best: touched.filter((i) => i.score).sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, 5),
    covers: [...touched].sort((a, b) => b.score - a.score).slice(0, 5),
    genres: countBy(touched, (i) => i.genres ?? []).slice(0, 5),
    decades: countBy(touched, decadeOf).slice(0, 4),
    fullest: fullest?.items.length ? { name: fullest.name, count: fullest.items.length } : null,
  };
}
