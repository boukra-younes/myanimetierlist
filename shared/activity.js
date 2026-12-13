// A small record of ranking changes, kept with each list from the moment this feature exists. Nothing before that is
// reconstructed: "Anime Wrapped" only reports what was actually recorded (plus the dates stored on the shows themselves).
//   { t: ms, k: "r" | "u", id, to?: tier name }   r = moved into a tier, u = moved back to Unranked
export const ACTIVITY_LIMIT = 4000;

const where = (list) => {
  const m = new Map();
  for (const id of list.pool) m.set(id, "pool");
  for (const t of list.tiers) for (const id of t.items) m.set(id, t.id);
  return m;
};

/** Events for what changed between two versions of one list. Adding or removing shows is recorded elsewhere (addedAt). */
export function diffActivity(before, after, now = Date.now()) {
  if (before.tiers === after.tiers && before.pool === after.pool) return [];
  const was = where(before);
  const names = new Map(after.tiers.map((t) => [t.id, t.name]));
  const out = [];
  for (const [id, to] of where(after)) {
    const from = was.get(id);
    if (from === undefined || from === to) continue; // new to the list, or unchanged
    out.push(to === "pool" ? { t: now, k: "u", id } : { t: now, k: "r", id, to: names.get(to) });
  }
  return out;
}

export function appendActivity(activity = [], events) {
  if (!events.length) return activity;
  const all = [...activity, ...events];
  return all.length > ACTIVITY_LIMIT ? all.slice(all.length - ACTIVITY_LIMIT) : all;
}

export function sanitizeActivity(raw, validId, str) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const e of raw) {
    if (!e || typeof e !== "object" || !Number.isFinite(e.t) || e.t <= 0 || (e.k !== "r" && e.k !== "u") || !validId(e.id)) continue;
    out.push({ t: Math.round(e.t), k: e.k, id: e.id, ...(e.k === "r" && typeof e.to === "string" ? { to: str(e.to, 40) } : {}) });
  }
  return out.slice(-ACTIVITY_LIMIT);
}
