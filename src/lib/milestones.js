// Episode milestones for a show being watched.
// Up to 100 episodes: a quarter, halfway, three quarters and the finale.
// Longer (or still airing with no count): one every 100 episodes, and the finale when it is known.

const QUARTERS = [[1 / 4, 'Quarter'], [1 / 2, 'Halfway'], [3 / 4, 'Three quarters']];

/** [{ at: episode, label }] in order. */
export function milestones(episodes, progress = 0) {
  const out = [];
  if (episodes && episodes <= 100) {
    for (const [share, label] of QUARTERS) {
      const at = Math.ceil(episodes * share);
      if (at > 0 && at < episodes && !out.some((m) => m.at === at)) out.push({ at, label });
    }
  } else {
    const top = episodes || Math.max(100, Math.ceil((progress + 1) / 100) * 100);
    for (let at = 100; at < top || (!episodes && at <= top); at += 100) out.push({ at, label: `${at} episodes` });
  }
  if (episodes) out.push({ at: episodes, label: 'Finale' });
  return out;
}

/** The next milestone not yet reached, or null. */
export const nextMilestone = (episodes, progress = 0) => milestones(episodes, progress).find((m) => m.at > progress) ?? null;

/**
 * Milestone dates after progress changes from `before` to `item.progress`.
 * Passed for the first time: dated now. Already passed when tracking began: dated 0 (date unknown).
 * Gone back below one: forgotten.
 */
export function stamp(before, item, now = Date.now()) {
  if (!Number.isInteger(item.progress)) return item.marks;
  const marks = {};
  const known = Number.isInteger(before?.progress);
  for (const { at } of milestones(item.episodes, item.progress)) {
    if (at > item.progress) continue;
    const key = String(at);
    marks[key] = before?.marks?.[key] ?? (known && before.progress < at ? now : 0);
  }
  return Object.keys(marks).length ? marks : undefined;
}
