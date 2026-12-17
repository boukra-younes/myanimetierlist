// New-episode alerts: when the next episodes of the shows being watched come out.
const WEEK = 7 * 86400000;
export const ALERT_DAYS = 14; // how far ahead notifications are planned; the plan is redone whenever the app opens
export const ALERT_MAX = 60; // phones keep only about 64 pending notifications

/** Episodes aired but not yet watched, for a show that is still coming out; 0 for anything else. */
export function freshEpisodes(item, airing) {
  const next = airing?.next;
  return next ? Math.max(0, next.episode - 1 - (item.progress ?? 0)) : 0;
}

/**
 * The notifications to schedule: for each show being watched, its next episode and the weekly ones after it, within
 * the next two weeks. `airing` is { id: { episodes, next: { episode, at } } }.
 */
export function planAlerts(items, airing, now = Date.now()) {
  const plan = [];
  for (const item of items) {
    if (item.status !== 'watching') continue;
    const a = airing[item.id];
    if (!a?.next) continue;
    for (let k = 0; k < 4; k++) {
      const episode = a.next.episode + k;
      const at = a.next.at + k * WEEK;
      if (a.episodes && episode > a.episodes) break;
      if (at <= now || at > now + ALERT_DAYS * 86400000) continue;
      plan.push({ id: Number(item.id) * 10 + k, title: item.title, body: `Episode ${episode} is out now`, at });
    }
  }
  return plan.sort((x, y) => x.at - y.at).slice(0, ALERT_MAX);
}
