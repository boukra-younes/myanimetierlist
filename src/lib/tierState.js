// Pure board reducer for ONE list. Returns the same object when nothing changes.
import { LIMITS, PALETTE, newId, sanitizeItem, sanitizeSeriesTiers } from '../../shared/schema.js';
import { ringOf, twinsOf } from './same.js';

export const locationOf = (list, id) => list.tiers.find((t) => t.items.includes(id))?.id ?? 'pool';

/**
 * Shows the tier list page leaves out of Unranked: on hold or dropped, not in a tier and without a score. There is
 * nothing to rank about them yet. They stay on the list, so the Library and everything else has them as before.
 */
export function restingIn(list) {
  const rests = (id) => ['on_hold', 'dropped'].includes(list.items[id]?.status) && !(list.items[id].score > 0);
  const ring = ringOf(list.same);
  // Shows that count as one item come and go together.
  return new Set(list.pool.filter((id) => (ring.get(id) ?? [id]).every((t) => !list.items[t] || rests(t))));
}

const isLocked = (list, id) => !!list.tiers.find((t) => t.id === id)?.locked;
const mapTiers = (list, fn) => ({ ...list, tiers: list.tiers.map(fn) });
const without = (list, set) => ({
  ...list,
  pool: list.pool.filter((id) => !set.has(id)),
  tiers: list.tiers.map((t) => (t.items.some((id) => set.has(id)) ? { ...t, items: t.items.filter((id) => !set.has(id)) } : t)),
});

function insert(arr, ids, beforeId) {
  const i = beforeId ? arr.indexOf(beforeId) : -1;
  return i < 0 ? [...arr, ...ids] : [...arr.slice(0, i), ...ids, ...arr.slice(i)];
}

function move(list, { ids, to, before }, now) {
  if (to !== 'pool' && !list.tiers.some((t) => t.id === to)) return list;
  if (isLocked(list, to)) return list;
  // Shows that count as one item move together, and none of them moves while any of them sits in a locked tier.
  const stuck = (id) => twinsOf(list, id).some((t) => list.items[t] && isLocked(list, locationOf(list, t)));
  const movable = [...new Set(ids.filter((id) => list.items[id] && !stuck(id)).flatMap((id) => twinsOf(list, id).filter((t) => list.items[t])))];
  if (!movable.length) return list;
  if (movable.includes(before)) return list;
  // Dropping between two that count as one lands before the pair, never inside it.
  if (before) {
    const row = to === 'pool' ? list.pool : list.tiers.find((t) => t.id === to).items;
    const mates = twinsOf(list, before).filter((t) => row.includes(t));
    if (mates.length > 1) before = mates.reduce((a, b) => (row.indexOf(b) < row.indexOf(a) ? b : a));
    if (movable.includes(before)) return list;
  }
  const next = without(list, new Set(movable));
  if (to === 'pool') next.pool = insert(next.pool, movable, before);
  else next.tiers = next.tiers.map((t) => (t.id === to ? { ...t, items: insert(t.items, movable, before) } : t));
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  if (same(next.pool, list.pool) && next.tiers.every((t, i) => same(t.items, list.tiers[i].items))) return list;
  if (to !== 'pool') {
    next.items = { ...list.items };
    for (const id of movable) if (locationOf(list, id) !== to) next.items[id] = { ...next.items[id], rankedAt: now };
  }
  return next;
}

// Remember what was removed; forget it again when the person adds it back.
function withExcluded(list, next) {
  if (next === list) return next;
  const excluded = new Set(list.excluded ?? []);
  for (const id of Object.keys(list.items)) if (!next.items[id]) excluded.add(id);
  for (const id of Object.keys(next.items)) excluded.delete(id);
  return { ...next, excluded: [...excluded] };
}

export function tierReducer(list, action, now) {
  const next = reduce(list, action, now);
  return withExcluded(list, next === list ? list : tidy(next, now));
}

// Shows that count as one item: forget the ones no longer on the list, and keep the rest together.
function tidy(list, now) {
  if (!list.same?.length) return list;
  const groups = list.same.map((g) => g.filter((id) => list.items[id])).filter((g) => g.length > 1);
  let next = list;
  if (groups.length !== list.same.length || groups.some((g, i) => g.length !== list.same[i].length)) {
    const { same, ...rest } = list;
    next = groups.length ? { ...rest, same: groups } : rest;
  }
  for (const g of groups) next = gather(next, g, now);
  return next;
}

/**
 * Puts everything in `group` into one place, side by side in the group's order. It goes where `prefer` is, else
 * where the show ranked most recently is, else (none ranked) Unranked. Does nothing if one of them is in a locked tier.
 */
export function gather(list, group, now, prefer) {
  const where = (id) => locationOf(list, id);
  if (group.some((id) => isLocked(list, where(id)))) return list;
  const ranked = group.filter((id) => where(id) !== 'pool');
  const stamp = (id) => list.items[id].rankedAt ?? 0;
  const anchor = group.includes(prefer) ? prefer : ranked.length ? ranked.reduce((best, id) => (stamp(id) > stamp(best) ? id : best)) : group[0];
  const to = where(anchor);
  const rowOf = (l) => (to === 'pool' ? l.pool : l.tiers.find((t) => t.id === to).items);
  const before = rowOf(list);
  const rest = without(list, new Set(group));
  const row = rowOf(rest);
  // Where the anchor was, counting only the shows that stay in the row.
  const index = before.slice(0, before.indexOf(anchor)).filter((id) => !group.includes(id)).length;
  const placed = [...row.slice(0, index), ...group, ...row.slice(index)];
  const unchanged = group.every((id) => where(id) === to) && before.length === placed.length && before.every((id, i) => id === placed[i]);
  if (unchanged) return list;
  const out = to === 'pool' ? { ...rest, pool: placed } : { ...rest, tiers: rest.tiers.map((t) => (t.id === to ? { ...t, items: placed } : t)) };
  if (to === 'pool') return out;
  out.items = { ...out.items };
  for (const id of group) if (where(id) !== to) out.items[id] = { ...out.items[id], rankedAt: now };
  return out;
}

function reduce(list, action, now = Date.now()) {
  switch (action.type) {
    case 'move': return move(list, action, now);
    // The one-card-per-series board keeps its own placements; the season board is left as it is.
    case 'seriesLayout': return { ...list, seriesTiers: sanitizeSeriesTiers(action.layout, list.tiers, list.items) };
    case 'link': { // two shows are the same item: they share a tier and sit side by side
      const [a, b] = action.ids;
      // Only ever a pair: a show that is already one item with another cannot join a third, or two different
      // seasons that share a movie would end up counted as one.
      if (a === b || !list.items[a] || !list.items[b] || twinsOf(list, a).length > 1 || twinsOf(list, b).length > 1) return list;
      const pair = [a, b];
      return gather({ ...list, same: [...(list.same ?? []), pair] }, pair, now, action.keep);
    }
    case 'unlink': { // the show stops counting as one with the others
      const group = (list.same ?? []).find((g) => g.includes(action.id));
      if (!group) return list;
      const same = list.same.filter((g) => g !== group);
      const { same: _old, ...rest } = list;
      return same.length ? { ...rest, same } : rest;
    }
    case 'renameTier': {
      const name = action.name.slice(0, LIMITS.tierName);
      return name ? mapTiers(list, (t) => (t.id === action.id && !t.locked ? { ...t, name } : t)) : list;
    }
    case 'colorTier': return mapTiers(list, (t) => (t.id === action.id && !t.locked ? { ...t, color: action.color } : t));
    case 'toggleLock': return mapTiers(list, (t) => (t.id === action.id ? { ...t, locked: !t.locked } : t));
    case 'addTier':
      if (list.tiers.length >= LIMITS.tiers) return list;
      return { ...list, tiers: [...list.tiers, { id: newId(), name: 'New', color: PALETTE[list.tiers.length % PALETTE.length], items: [] }] };
    case 'duplicateTier': {
      // An item can only be in one place, so "with contents" moves them into the copy.
      const i = list.tiers.findIndex((t) => t.id === action.id);
      const src = list.tiers[i];
      if (!src || src.locked || list.tiers.length >= LIMITS.tiers) return list;
      const copy = { ...src, id: newId(), items: action.withContents ? src.items : [] };
      const tiers = [...list.tiers];
      if (action.withContents) tiers[i] = { ...src, items: [] };
      tiers.splice(i + 1, 0, copy);
      return { ...list, tiers };
    }
    case 'deleteTier': {
      const tier = list.tiers.find((t) => t.id === action.id);
      const dest = action.to ?? 'pool';
      if (!tier || tier.locked || list.tiers.length <= 1 || dest === tier.id || isLocked(list, dest)) return list;
      const tiers = list.tiers.filter((t) => t !== tier);
      if (dest === 'pool') return { ...list, tiers, pool: [...list.pool, ...tier.items] };
      if (!tiers.some((t) => t.id === dest)) return list;
      return { ...list, tiers: tiers.map((t) => (t.id === dest ? { ...t, items: [...t.items, ...tier.items] } : t)) };
    }
    case 'moveTier': {
      const i = list.tiers.findIndex((t) => t.id === action.id);
      const j = i + action.by;
      if (i < 0 || j < 0 || j >= list.tiers.length || list.tiers[i].locked) return list;
      const tiers = [...list.tiers];
      [tiers[i], tiers[j]] = [tiers[j], tiers[i]];
      return { ...list, tiers };
    }
    case 'applyTemplate': {
      const make = (t) => ({ id: newId(), name: t.name, color: t.color, items: [] });
      if (action.mode === 'append') {
        const added = action.tiers.slice(0, LIMITS.tiers - list.tiers.length).map(make);
        return added.length ? { ...list, tiers: [...list.tiers, ...added] } : list;
      }
      // Replace: locked tiers stay put; contents follow a tier of the same name, else go to Unranked.
      const key = (s) => s.trim().toLowerCase();
      const fresh = action.tiers.slice(0, LIMITS.tiers - list.tiers.filter((t) => t.locked).length).map(make);
      const spare = [];
      for (const old of list.tiers.filter((t) => !t.locked)) {
        const match = fresh.find((t) => key(t.name) === key(old.name));
        if (match) match.items.push(...old.items);
        else spare.push(...old.items);
      }
      const tiers = [...fresh];
      list.tiers.forEach((t, i) => { if (t.locked) tiers.splice(Math.min(i, tiers.length), 0, t); });
      return { ...list, tiers, pool: [...list.pool, ...spare] };
    }
    case 'applyRanking': {
      // placements: { tierId: [ids best first] }. Locked tiers and their shows are left alone.
      const open = new Set(list.tiers.filter((t) => !t.locked).map((t) => t.id));
      const movable = (id) => list.items[id] && !isLocked(list, locationOf(list, id));
      const plan = Object.fromEntries(Object.entries(action.placements).filter(([t]) => open.has(t)).map(([t, ids]) => [t, ids.filter(movable)]));
      const moved = new Set(Object.values(plan).flat());
      if (!moved.size) return list;
      const next = without(list, moved);
      next.tiers = next.tiers.map((t) => (plan[t.id] ? { ...t, items: [...plan[t.id], ...t.items] } : t));
      next.items = { ...list.items };
      for (const id of moved) next.items[id] = { ...next.items[id], rankedAt: now };
      return next;
    }
    case 'autoFill': {
      const open = list.tiers.filter((t) => !t.locked);
      if (!open.length) return list;
      const placed = new Map();
      for (const id of list.pool) {
        const score = list.items[id].score;
        // 10-9 -> first tier, then one tier per point, the rest in the last tier.
        if (score) placed.set(id, open[Math.min(open.length - 1, Math.max(0, 9 - score))].id);
      }
      if (!placed.size) return list;
      const items = { ...list.items };
      for (const id of placed.keys()) items[id] = { ...items[id], rankedAt: now };
      return {
        ...list, items,
        pool: list.pool.filter((id) => !placed.has(id)),
        tiers: list.tiers.map((t) => ({ ...t, items: [...t.items, ...[...placed].filter(([, to]) => to === t.id).map(([id]) => id)] })),
      };
    }
    case 'unrankAll': {
      const ids = list.tiers.filter((t) => !t.locked).flatMap((t) => t.items);
      return ids.length ? { ...list, pool: [...list.pool, ...ids], tiers: list.tiers.map((t) => (t.locked ? t : { ...t, items: [] })) } : list;
    }
    case 'clear': {
      const ids = [...list.pool, ...list.tiers.filter((t) => !t.locked).flatMap((t) => t.items)];
      return ids.length ? tierReducer(list, { type: 'remove', ids }, now) : list;
    }
    case 'remove': {
      const set = new Set(action.ids.filter((id) => list.items[id] && !isLocked(list, locationOf(list, id))));
      if (!set.size) return list;
      return { ...without(list, set), items: Object.fromEntries(Object.entries(list.items).filter(([id]) => !set.has(id))) };
    }
    case 'addItems': {
      // Merge by MAL id: existing ranking is kept, new shows are appended to the pool.
      const items = { ...list.items };
      const added = [];
      let changed = false;
      for (const raw of action.items) {
        const item = sanitizeItem(raw, raw.id);
        if (!item) continue;
        const old = items[item.id];
        if (old) items[item.id] = { ...old, ...item, addedAt: old.addedAt, rankedAt: old.rankedAt };
        else if (item.status !== 'plan_to_watch' && Object.keys(items).length < LIMITS.items) { items[item.id] = { ...item, addedAt: now }; added.push(item.id); }
        else continue;
        changed = true;
      }
      return changed ? { ...list, items, pool: [...list.pool, ...added] } : list;
    }
    default: return list;
  }
}

/** Activity events for the board difference between two versions of a list. */
export function activityDiff(before, after, now = Date.now()) {
  if (before.tiers === after.tiers) return [];
  const where = (l) => new Map(l.tiers.flatMap((t) => t.items.map((id) => [id, t.id])));
  const a = where(before), b = where(after);
  const events = [];
  for (const [id, to] of b) if (a.get(id) !== to) events.push({ t: now, k: 'r', id, to });
  for (const id of a.keys()) if (!b.has(id) && after.items[id]) events.push({ t: now, k: 'u', id });
  return events;
}
