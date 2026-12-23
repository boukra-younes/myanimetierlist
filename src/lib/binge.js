import { isLong } from './chapter.js';

// Binge time: how long a show takes to watch in one go. Episodes times the length of an episode, nothing guessed:
// without both numbers there is no time. A show still airing without a known total counts the episodes aired so far.

/** { minutes, episodes, perEpisode, partial } or null. `aired` is only used when the total is not known. */
export function bingeOf({ episodes, duration, aired } = {}) {
  const per = Number(duration);
  if (!(per > 0)) return null;
  const total = Number(episodes) > 0 ? Math.floor(Number(episodes)) : null;
  const count = total ?? (Number(aired) > 0 ? Math.floor(Number(aired)) : null);
  if (!count) return null;
  return { minutes: Math.round(count * per), episodes: count, perEpisode: per, partial: total === null };
}

/** 45m, 5h 12m, 27h, 4d 3h: minutes up to a hundred hours, days after that. */
export function formatBinge(minutes) {
  const m = Math.round(minutes);
  if (!(m > 0)) return '';
  if (m < 60) return `${m}m`;
  if (m < 6000) return `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`;
  const days = Math.floor(m / 1440);
  const hours = Math.round((m % 1440) / 60);
  return hours === 24 ? `${days + 1}d` : `${days}d${hours ? ` ${hours}h` : ''}`;
}

// What is worth watching next to a show but not needed for its story: side stories, spin-offs, and the OVAs and
// short specials that come before or after it (a long one is part of the story). Alternative versions and recaps repeat it, so they are not extra time.
const SIDE = new Set(['SIDE_STORY', 'SPIN_OFF']);
const CHAIN = new Set(['SEQUEL', 'PREQUEL']);
const SHORT_FORMATS = new Set(['OVA', 'SPECIAL']);

/**
 * The optional content of a show: its `relations` ([{ type, show }]) that are side material, are in the
 * person's Plan to Watch (`onPlan(id)`), have aired, and have a known length.
 * Returns { items: [{ show, binge }], unknown: [shows without a known length], minutes }.
 */
export function optionalContent(relations, onPlan) {
  const seen = new Set();
  const items = [];
  const unknown = [];
  for (const { type, show } of relations ?? []) {
    if (!show || seen.has(show.id)) continue;
    const side = SIDE.has(type) || (CHAIN.has(type) && SHORT_FORMATS.has(show.format) && !isLong(show));
    if (!side || show.format === 'MUSIC' || !onPlan(show.id)) continue;
    if (show.airing === 'NOT_YET_RELEASED' || show.airing === 'CANCELLED') continue;
    seen.add(show.id);
    const binge = bingeOf(show);
    if (binge) items.push({ show, binge }); else unknown.push(show);
  }
  return { items, unknown, minutes: items.reduce((n, i) => n + i.binge.minutes, 0) };
}
