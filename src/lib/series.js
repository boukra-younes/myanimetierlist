// Seasons, parts and movies of one anime, put together.
// A record is what AniList says about one show: { f: format, e: [[relationType, malId, format], ...] }.
// Sequels and prequels are the main story. Movies, specials and recaps hanging off it are extras:
// they join the series, but its score only counts the main story.

import { SERIES_FORMATS, isChapter, leadsOn } from './chapter.js';
import { ringOf } from './same.js';

const CHAIN = new Set(['SEQUEL', 'PREQUEL']);
const JOINS = new Set(['SEQUEL', 'PREQUEL', 'PARENT', 'SIDE_STORY', 'SUMMARY']);

function sets() {
  const up = new Map();
  const find = (x) => {
    let root = x;
    while (up.has(root) && up.get(root) !== root) root = up.get(root);
    while (x !== root) { const next = up.get(x) ?? root; up.set(x, root); x = next; }
    return root;
  };
  return { find, join: (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) up.set(ra, rb); } };
}

/**
 * `records`: Map of MAL id -> record. Returns { groupOf: Map id -> group id, canon: Set of ids }
 * for the ids asked about. An id AniList does not know stands alone and counts as main story.
 * `same`: groups of shows the person said are one item ([[id, id], ...]); they join the same series as the main story.
 */
export function buildSeries(records, ids, same = []) {
  const all = sets();
  const chain = sets();
  const format = new Map();
  const sides = new Map(); // id -> relation types it has
  for (const [id, r] of records) sides.set(id, new Set(r.e.map(([type]) => type)));
  // Two parts of a story that each have sequels or prequels of their own, and are linked as alternative versions,
  // are one story (Steins;Gate continues into Steins;Gate 0 only through an OVA listed as its alternative version).
  const storyPart = (id) => [...(sides.get(id) ?? [])].some((type) => CHAIN.has(type));
  for (const [id, r] of records) {
    if (r.f) format.set(id, r.f);
    for (const [type, other, f] of r.e) {
      if (f && !format.has(other)) format.set(other, f);
      const bridge = type === 'ALTERNATIVE' && storyPart(id) && storyPart(other);
      if (!JOINS.has(type) && !bridge) continue;
      all.join(id, other);
      if (CHAIN.has(type) || bridge) chain.join(id, other);
    }
  }
  for (const g of same) for (const id of g.slice(1)) { all.join(g[0], id); chain.join(g[0], id); }
  const linked = new Set(same.flat());
  // The main story of a series is its chain with the most TV seasons, then the longest chain.
  const tally = new Map(); // chain root -> [seasons, size]
  for (const [id, f] of format) {
    const t = tally.get(chain.find(id)) ?? [0, 0];
    tally.set(chain.find(id), [t[0] + (SERIES_FORMATS.has(f) ? 1 : 0), t[1] + 1]);
  }
  const main = new Map(); // series root -> chain root
  for (const [root, t] of tally) {
    const series = all.find(root);
    const best = main.get(series);
    const bt = best && tally.get(best);
    if (!bt || t[0] > bt[0] || (t[0] === bt[0] && t[1] > bt[1])) main.set(series, root);
  }
  const groupOf = new Map();
  const canon = new Set();
  for (const raw of ids) {
    const id = String(raw);
    if (!records.has(id) && !linked.has(id)) { groupOf.set(id, id); canon.add(id); continue; }
    const series = all.find(id);
    groupOf.set(id, series);
    const f = format.get(id);
    const inMain = chain.find(id) === main.get(series);
    if (inMain && !records.get(id)?.recap && isChapter(f, sides.get(id) ?? [], records.get(id)?.long)) canon.add(id);
  }
  // Shows that count as one item are all main story, or none are.
  for (const g of same) if (g.some((id) => canon.has(id))) for (const id of g) if (groupOf.has(id)) canon.add(id);
  return { groupOf, canon };
}

/** `ids` with the shows that count as one item side by side (the first of them leads), the rest in their order. */
export function keepTogether(ids, same) {
  const ring = ringOf(same);
  const placed = new Set();
  const out = [];
  for (const id of ids) {
    if (placed.has(id)) continue;
    for (const mate of (ring.get(id) ?? [id]).filter((m) => ids.includes(m))) if (!placed.has(mate)) { placed.add(mate); out.push(mate); }
  }
  return out;
}

/** One group per item: shows that count as one item together, everything else alone. */
export const byItem = (ids, same) => {
  const ring = ringOf(same);
  const done = new Set();
  const out = [];
  for (const id of ids) {
    if (done.has(id)) continue;
    const group = (ring.get(id) ?? [id]).filter((m) => ids.includes(m));
    group.forEach((m) => done.add(m));
    out.push(group);
  }
  return out;
};

/** Members of each group among `ids`, in story order: main story first, then by year. */
export function collect(ids, series, infoOf, same) {
  const groups = new Map();
  for (const id of ids) {
    const g = series?.groupOf.get(id) ?? id;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(id);
  }
  const year = (id) => infoOf(id)?.year || 9999;
  const isCanon = (id) => !series || series.canon.has(id) || !series.groupOf.has(id);
  for (const members of groups.values()) {
    members.sort((a, b) => Number(isCanon(b)) - Number(isCanon(a)) || year(a) - year(b) || Number(a) - Number(b));
  }
  return [...groups.values()].map((members) => (same?.length ? keepTogether(members, same) : members));
}

/** The score of a series: the mean of its scored main-story parts. Extras only count when there is no main story. */
export function seriesScore(members, series, scoreOf, same) {
  const canon = members.filter((id) => !series || series.canon.has(id) || !series.groupOf.has(id));
  const pool = canon.length ? canon : members;
  // Shows that count as one item are one score: the mean of theirs.
  const pick = byItem(pool, same).map((g) => g.map(scoreOf).filter((s) => s > 0)).filter((s) => s.length).map((s) => s.reduce((a, b) => a + b, 0) / s.length);
  return pick.length ? Math.round((pick.reduce((a, b) => a + b, 0) / pick.length) * 10) / 10 : 0;
}

/**
 * The board with one card per series. Placements made in this view are kept in `list.seriesTiers`
 * ({ tierId or 'pool': [ids] }, any member id stands for its series). A series never placed here goes to the
 * tier its main story sits in on the season board, on average, or to Unranked.
 */
export function seriesBoard(list, series) {
  const ids = [...list.tiers.flatMap((t) => t.items), ...list.pool];
  const groups = collect(ids, series, (id) => list.items[id], list.same);
  const keyOf = new Map();
  for (const members of groups) for (const id of members) keyOf.set(id, members[0]);
  const membersOf = new Map(groups.map((m) => [m[0], m]));
  const tierIndex = new Map(list.tiers.flatMap((t, i) => t.items.map((id) => [id, i])));

  const placed = new Map(list.tiers.map((t) => [t.id, []]));
  const done = new Set();
  for (const t of list.tiers) {
    for (const id of list.seriesTiers?.[t.id] ?? []) {
      const key = keyOf.get(id);
      if (!key || done.has(key)) continue;
      done.add(key);
      placed.get(t.id).push(key);
    }
  }
  const pool = [];
  for (const id of list.seriesTiers?.pool ?? []) {
    const key = keyOf.get(id);
    if (key && !done.has(key)) { done.add(key); pool.push(key); }
  }
  for (const members of groups) {
    const key = members[0];
    if (done.has(key)) continue;
    const isCanon = (id) => !series || series.canon.has(id) || !series.groupOf.has(id);
    const ranked = (only) => byItem(members.filter((id) => tierIndex.has(id) && (!only || isCanon(id))), list.same).map((g) => tierIndex.get(g[0]));
    const at = ranked(true).length ? ranked(true) : ranked(false);
    if (!at.length) { pool.push(key); continue; }
    const tier = list.tiers[Math.round(at.reduce((a, b) => a + b, 0) / at.length)];
    placed.get(tier.id).push(key);
  }

  const items = {};
  for (const [key, members] of membersOf) {
    const lead = list.items[key];
    const statuses = members.map((id) => list.items[id].status);
    const status = statuses.includes('watching') ? 'watching' : statuses.every((s) => s === statuses[0]) ? statuses[0] : 'completed';
    items[key] = { ...lead, status, score: seriesScore(members, series, (id) => list.items[id].score, list.same), parts: byItem(members, list.same).length, members };
  }
  return {
    ...list, items, pool,
    tiers: list.tiers.map((t) => ({ ...t, items: placed.get(t.id) })),
  };
}

/** The card of a board that shows `id`: its own, or its series'. */
export const cardOf = (board, id) => (board.items[id] ? id : Object.values(board.items).find((g) => g.members?.includes(id))?.id ?? id);

/** The layout to store after moving series `keys` (in the board from seriesBoard) to `to`, before `before`. */
export function moveSeries(board, keys, to, before) {
  const locked = new Set(board.tiers.filter((t) => t.locked).map((t) => t.id));
  if (locked.has(to)) return null;
  const from = (key) => board.tiers.find((t) => t.items.includes(key))?.id;
  const moving = keys.filter((k) => board.items[k] && !locked.has(from(k)) && k !== before);
  if (!moving.length) return null;
  const out = {};
  for (const [id, items] of [...board.tiers.map((t) => [t.id, t.items]), ['pool', board.pool]]) {
    let row = items.filter((k) => !moving.includes(k));
    if (id === to) {
      const i = before ? row.indexOf(before) : -1;
      row = i < 0 ? [...row, ...moving] : [...row.slice(0, i), ...moving, ...row.slice(i)];
    }
    if (row.length) out[id] = row;
  }
  return out;
}

/**
 * Sequels of shows that were watched (or are being watched) that are not on the list, the saved shows or the
 * ones the person said no to. Only the main story counts. Returns [{ from, to }]; the same sequel is named once.
 * `records` as in buildSeries; `skip` is a Set of ids to leave out.
 */
export function unseenSequels(list, records, skip = new Set()) {
  const out = [];
  const named = new Set();
  const known = new Set([...Object.keys(list.items), ...(list.excluded ?? []), ...skip]);
  for (const [from, item] of Object.entries(list.items)) {
    if (item.status !== 'completed' && item.status !== 'watching') continue;
    for (const [type, to, format] of records.get(from)?.e ?? []) {
      if (type !== 'SEQUEL' || known.has(to) || named.has(to) || !leadsOn(records, to, format)) continue;
      named.add(to);
      out.push({ from, to });
    }
  }
  return out;
}
