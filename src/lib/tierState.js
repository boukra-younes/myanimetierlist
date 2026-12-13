// Board state for ONE tier list: what's in each tier, what's unranked, and the anime details.
// Shape: { items: { [malId]: {id, title, status, score, img} }, pool: [ids], tiers: [{id, name, color, items: [ids]}] }
// (Multiple lists, undo/redo and saving live in store.js and storage.js; this file is only the board logic.)
import { COLORS, LIMITS, freshBoard, newTierId } from "../../shared/schema.js";

export { COLORS };

export const freshState = freshBoard;

export const isTierState = (s) => !!s && typeof s.items === "object" && Array.isArray(s.pool) && Array.isArray(s.tiers);

export const allPlaced = (state) => [...state.pool, ...state.tiers.flatMap((t) => t.items)];

export const META_KEYS = ["genres", "year", "members", "alPopularity", "format", "studios"];
const pickMeta = (a) => Object.fromEntries(META_KEYS.filter((k) => a[k] !== undefined).map((k) => [k, a[k]]));

export const lockedIds = (state) => new Set(state.tiers.filter((t) => t.locked).flatMap((t) => t.items));
const containerOf = (state, id) => state.tiers.find((t) => t.items.includes(id))?.id ?? "pool";

/** Remember when a show last changed tier (drives "Recently ranked"). */
function markRanked(items, ids, at) {
  if (!at || !ids.length) return items;
  const out = { ...items };
  for (const id of ids) if (out[id]) out[id] = { ...out[id], rankedAt: at };
  return out;
}

function removeEverywhere(state, id) {
  return {
    ...state,
    pool: state.pool.filter((x) => x !== id),
    tiers: state.tiers.map((t) => ({ ...t, items: t.items.filter((x) => x !== id) })),
  };
}

function insert(list, id, beforeId) {
  const out = [...list];
  const i = beforeId ? out.indexOf(beforeId) : -1;
  if (i >= 0) out.splice(i, 0, id);
  else out.push(id);
  return out;
}

export function tierReducer(state, action) {
  switch (action.type) {
    case "replace":
      return action.state;

    case "move": {
      // action: { id, to: tierId | "pool", before?: id }
      if (action.id === action.before) return state;
      const from = containerOf(state, action.id);
      const locked = (z) => state.tiers.find((t) => t.id === z)?.locked;
      if (locked(from) || locked(action.to)) return state;
      if (action.to !== "pool" && !state.tiers.some((t) => t.id === action.to)) return state;
      const s = removeEverywhere(state, action.id);
      if (action.to === "pool") return { ...s, pool: insert(s.pool, action.id, action.before) };
      return {
        ...s,
        items: from === action.to ? s.items : markRanked(s.items, [action.id], action.at),
        tiers: s.tiers.map((t) => (t.id === action.to ? { ...t, items: insert(t.items, action.id, action.before) } : t)),
      };
    }

    case "moveMany": {
      // action: { ids, to: tierId | "pool" } – keeps the given order; shows in locked tiers stay put
      const target = action.to === "pool" ? null : state.tiers.find((t) => t.id === action.to);
      if (action.to !== "pool" && (!target || target.locked)) return state;
      const stuck = lockedIds(state);
      const ids = [...new Set(action.ids)].filter((id) => state.items[id] && !stuck.has(id) && containerOf(state, id) !== action.to);
      if (!ids.length) return state;
      const gone = new Set(ids);
      const pool = state.pool.filter((x) => !gone.has(x));
      const tiers = state.tiers.map((t) => ({ ...t, items: t.items.filter((x) => !gone.has(x)) }));
      if (!target) return { ...state, pool: [...pool, ...ids], tiers };
      return { ...state, items: markRanked(state.items, ids, action.at), pool, tiers: tiers.map((t) => (t.id === target.id ? { ...t, items: [...t.items, ...ids] } : t)) };
    }

    case "applyRanking": {
      // action: { tierIds: [tier ids, best first], groups: [[ids] for each tier id] } – places each group into its tier in the
      // given order, after what is already there. Locked tiers, and shows sitting in them, are left alone.
      const stuck = lockedIds(state);
      const by = {};
      action.tierIds.forEach((tid, i) => {
        const tier = state.tiers.find((t) => t.id === tid);
        if (tier && !tier.locked) by[tid] = (action.groups[i] || []).filter((id) => state.items[id] && !stuck.has(id));
      });
      const moved = new Set(Object.values(by).flat());
      if (!moved.size) return state;
      return {
        ...state,
        items: markRanked(state.items, [...moved], action.at),
        pool: state.pool.filter((x) => !moved.has(x)),
        tiers: state.tiers.map((t) => (t.locked ? t : { ...t, items: [...t.items.filter((x) => !moved.has(x)), ...(by[t.id] || [])] })),
      };
    }

    case "remove": {
      const stuck = lockedIds(state);
      const gone = new Set(action.ids.filter((id) => state.items[id] && !stuck.has(id)));
      if (!gone.size) return state;
      return {
        ...state,
        items: Object.fromEntries(Object.entries(state.items).filter(([id]) => !gone.has(id))),
        pool: state.pool.filter((x) => !gone.has(x)),
        tiers: state.tiers.map((t) => ({ ...t, items: t.items.filter((x) => !gone.has(x)) })),
      };
    }

    case "toggleLock":
      return {
        ...state,
        tiers: state.tiers.map((t) => {
          if (t.id !== action.id) return t;
          const { locked, ...rest } = t;
          return locked ? rest : { ...rest, locked: true };
        }),
      };

    case "applyTemplate": {
      // Replace the tiers; shows keep their tier when the new set has one with the same name, else go to Unranked.
      if (!action.tiers?.length) return state;
      if (action.mode === "append") {
        // keep every tier and ranking as is; add the template's tiers at the bottom
        const room = Math.max(0, LIMITS.tiers - state.tiers.length);
        const extra = action.tiers.slice(0, room).map((t) => ({ id: newTierId(), name: t.name, color: t.color, items: [] }));
        return extra.length ? { ...state, tiers: [...state.tiers, ...extra] } : state;
      }
      if (state.tiers.some((t) => t.locked)) return state;
      const tiers = action.tiers.map((t) => ({ id: newTierId(), name: t.name, color: t.color, items: [] }));
      const pool = [...state.pool];
      for (const old of state.tiers) {
        const match = tiers.find((t) => t.name.toLowerCase() === old.name.toLowerCase());
        (match ? match.items : pool).push(...old.items);
      }
      return { ...state, tiers, pool };
    }

    case "import": {
      // action: { list: [{id, title, status, score, img?}] } – keeps existing placements, adds new shows to Unranked
      const items = { ...state.items };
      for (const a of action.list) {
        const prev = items[a.id];
        items[a.id] = {
          ...prev,
          id: a.id,
          title: a.title || prev?.title || `#${a.id}`,
          status: a.status,
          score: a.score,
          ...(a.img ? { img: a.img } : {}),
          ...pickMeta(a),
          ...(!prev && action.at ? { addedAt: action.at } : {}),
        };
      }
      const placed = new Set(allPlaced(state));
      const added = [...new Set(action.list.map((a) => a.id))].filter((id) => !placed.has(id));
      return { ...state, items, pool: [...state.pool, ...added] };
    }

    case "setMal": {
      // action: { id, status?, score? } – mirrors a change made on MyAnimeList
      const it = state.items[action.id];
      if (!it) return state;
      const next = { ...it };
      if (action.status !== undefined) next.status = action.status;
      if (action.score !== undefined) next.score = action.score;
      return { ...state, items: { ...state.items, [action.id]: next } };
    }
    case "covers": {
      // action: { covers: { [id]: {img, title, genres, year, ...} } } – fills in artwork and metadata
      const items = { ...state.items };
      for (const [id, c] of Object.entries(action.covers)) {
        const it = items[id];
        if (!it) continue;
        const next = { ...it, ...pickMeta(c), title: it.title.startsWith("#") && c.title ? c.title : it.title };
        if (it.img || c.img) next.img = it.img || c.img;
        items[id] = next;
      }
      return { ...state, items };
    }

    case "addTier":
      return { ...state, tiers: [...state.tiers, { id: newTierId(), name: "New", color: COLORS[state.tiers.length % COLORS.length], items: [] }] };

    case "renameTier":
      return { ...state, tiers: state.tiers.map((t) => (t.id === action.id && !t.locked ? { ...t, name: action.name } : t)) };

    case "recolorTier":
      return {
        ...state,
        tiers: state.tiers.map((t) => (t.id === action.id && !t.locked ? { ...t, color: COLORS[(COLORS.indexOf(t.color) + 1) % COLORS.length] } : t)),
      };

    case "moveTier": {
      const i = state.tiers.findIndex((t) => t.id === action.id);
      const j = i + action.dir;
      if (i < 0 || j < 0 || j >= state.tiers.length || state.tiers[i].locked || state.tiers[j].locked) return state;
      const tiers = [...state.tiers];
      [tiers[i], tiers[j]] = [tiers[j], tiers[i]];
      return { ...state, tiers };
    }

    case "deleteTier": {
      // action: { id, to?: tierId | "pool" } – where its shows go (default: Unranked). They are never dropped.
      const t = state.tiers.find((x) => x.id === action.id);
      if (!t || t.locked) return state;
      const dest = action.to && action.to !== "pool" ? state.tiers.find((x) => x.id === action.to && x.id !== t.id && !x.locked) : null;
      const rest = state.tiers.filter((x) => x.id !== action.id);
      if (!dest) return { ...state, pool: [...t.items, ...state.pool], tiers: rest };
      return { ...state, items: markRanked(state.items, t.items, action.at), tiers: rest.map((x) => (x.id === dest.id ? { ...x, items: [...x.items, ...t.items] } : x)) };
    }

    case "duplicateTier": {
      // the copy has the same look but no shows (a show can only be in one tier)
      const i = state.tiers.findIndex((x) => x.id === action.id);
      if (i < 0 || state.tiers.length >= LIMITS.tiers) return state;
      const src = state.tiers[i];
      const copy = { id: newTierId(), name: `${src.name} copy`.slice(0, 40), color: src.color, items: [] };
      return { ...state, tiers: [...state.tiers.slice(0, i + 1), copy, ...state.tiers.slice(i + 1)] };
    }

    case "setTierColor":
      if (!/^#[0-9a-f]{6}$/i.test(action.color || "")) return state;
      return { ...state, tiers: state.tiers.map((t) => (t.id === action.id && !t.locked && t.color !== action.color ? { ...t, color: action.color } : t)) };

    case "unrankAll":
      return {
        ...state,
        pool: [...state.pool, ...state.tiers.filter((t) => !t.locked).flatMap((t) => t.items)],
        tiers: state.tiers.map((t) => (t.locked ? t : { ...t, items: [] })),
      };

    case "autoScore": {
      // 10 -> top tier, 1 -> bottom tier; unscored shows stay unranked
      const n = state.tiers.length;
      if (!n) return state;
      const tiers = state.tiers.map((t) => (t.locked ? t : { ...t, items: [] }));
      const pool = [];
      const ranked = [];
      const stuck = lockedIds(state);
      for (const id of allPlaced(state)) {
        if (stuck.has(id)) continue;
        const s = state.items[id]?.score || 0;
        if (!s) { pool.push(id); continue; }
        const idx = Math.min(n - 1, Math.max(0, Math.round(((10 - s) / 9) * (n - 1))));
        if (tiers[idx].locked) { pool.push(id); continue; }
        tiers[idx].items.push(id);
        if (containerOf(state, id) !== tiers[idx].id) ranked.push(id);
      }
      tiers.forEach((t) => { if (!t.locked) t.items.sort((a, b) => (state.items[b]?.score || 0) - (state.items[a]?.score || 0)); });
      return { ...state, items: markRanked(state.items, ranked, action.at), tiers, pool };
    }

    case "clear": {
      if (!state.tiers.some((t) => t.locked)) return freshState();
      const keep = lockedIds(state);
      return {
        items: Object.fromEntries(Object.entries(state.items).filter(([id]) => keep.has(id))),
        pool: [],
        tiers: state.tiers.map((t) => (t.locked ? t : { ...t, items: [] })),
      };
    }

    default:
      return state;
  }
}

const KEY = "mal-tierlist-v1"; // preference keys keep their original prefix so existing settings carry over

export function loadPref(name, fallback = "") {
  try { return localStorage.getItem(`${KEY}-${name}`) ?? fallback; } catch { return fallback; }
}

export function savePref(name, value) {
  try { localStorage.setItem(`${KEY}-${name}`, value); } catch { /* storage unavailable */ }
}
