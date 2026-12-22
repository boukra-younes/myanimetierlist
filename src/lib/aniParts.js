// One MyAnimeList entry can be several on AniList: "The Final Chapters" is 2 episodes on MyAnimeList, and "Special 1" and
// "Special 2" with one each on AniList. The app counts in MyAnimeList's entries; here they are put together and taken apart.
// parts: [{ aniId, episodes }] in watching order, adding up to MyAnimeList's episodes.

const sum = (list) => list.reduce((n, x) => n + x, 0);

/** The AniList entries of the parts (Map aniId -> entry) as one entry of the MyAnimeList show, or null when none is there. */
export function joinParts(id, parts, entries) {
  const own = parts.map((p) => entries.get(p.aniId));
  const there = own.filter(Boolean);
  if (!there.length) return null;
  const seen = parts.map((p, i) => (own[i]?.status === 'completed' ? p.episodes : Math.min(own[i]?.progress ?? 0, p.episodes)));
  const progress = sum(seen);
  const all = own.every((e) => e?.status === 'completed');
  const now = own.find((e) => e && e.status !== 'completed'); // the part being watched
  const status = all ? 'completed' : now && now.status !== 'plan_to_watch' ? now.status : progress ? 'watching' : 'plan_to_watch';
  const finished = all ? own.at(-1).finished : undefined; // one part finished is not the show finished
  const started = there[0].started;
  const { started: _s, finished: _f, ...first } = there[0];
  return {
    ...first, id, status, progress, score: there.find((e) => e.score)?.score ?? 0, episodes: sum(parts.map((p) => p.episodes)),
    ...(started && { started }), ...(finished && { finished }), updated: Math.max(...there.map((e) => e.updated ?? 0)),
    parts, entryIds: there.map((e) => e.entryId),
  };
}

/** True when the two counts are too far apart to be the same episodes (13 and 26: one site has the seasons apart). */
export const apart = (mal, ani) => mal > 0 && ani > 0 && Math.max(mal, ani) / Math.min(mal, ani) >= 1.5;

/** A change counted in MyAnimeList's episodes (`mal` in all) for an AniList entry of `ani` episodes. */
export function fitCount(patch, mal, ani) {
  if (!mal || !ani || mal === ani) return patch;
  if (patch.status !== 'completed') return Number.isFinite(patch.progress) ? { ...patch, progress: Math.min(patch.progress, ani) } : patch;
  if (ani > mal && apart(mal, ani)) { const { finished: _, ...rest } = patch; return { ...rest, status: 'watching', progress: mal }; } // only its first season is finished
  return { ...patch, progress: ani };
}

/**
 * A change to the MyAnimeList show -> the changes to its parts. `entries` (Map aniId -> { status, progress }) is what is
 * known to be on AniList. A part not reached yet is left alone, unless it says it was started: episodes can be taken back.
 * AniList does not change a status by itself, so a part that is being watched (again) is told so.
 */
export function spreadParts(parts, patch, entries = new Map()) {
  const { started, finished, ...rest } = patch;
  const done = (p) => entries.get(p.aniId)?.status === 'completed';
  const known = Number.isFinite(patch.progress);
  let at = parts.length; // the part being watched now
  if (patch.status !== 'completed') {
    let left = patch.progress;
    at = known ? parts.findIndex((p) => { if (left < p.episodes) return true; left -= p.episodes; return false; }) : parts.findIndex((p) => !done(p));
    if (at < 0) at = parts.length - (patch.status ? 1 : 0); // everything counted, but not marked as finished: the last part carries the status
  }
  const before = sum(parts.slice(0, at).map((p) => p.episodes));
  return parts.map((p, i) => {
    const e = entries.get(p.aniId);
    let out;
    if (i < at) out = known || patch.status === 'completed' ? { ...rest, status: 'completed', progress: p.episodes } : e || !i ? { score: patch.score } : null;
    else if (i === at && i && !e && !patch.status && !known) out = null; // a score alone does not start a part
    else if (i === at) out = { ...rest, ...(known && { progress: Math.min(p.episodes, Math.max(0, patch.progress - before)) }), ...(!patch.status && known && (!e || ['completed', 'plan_to_watch'].includes(e.status)) && { status: 'watching' }) };
    else out = known && e && (e.progress > 0 || done(p) || e.status === 'watching') ? { status: 'plan_to_watch', progress: 0 } : null;
    if (!out) return null;
    if (started && i === 0) out.started = started;
    if (finished && i === Math.min(at, parts.length - 1)) out.finished = finished;
    return Object.values(out).some((v) => v !== undefined) ? { ...out, aniId: p.aniId } : null;
  }).filter(Boolean);
}
