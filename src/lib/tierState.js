// Tier list state: what's in each tier, what's unranked, and the anime details.
// Shape: { items: { [malId]: {id, title, status, score, img} }, pool: [ids], tiers: [{id, name, color, items: [ids]}] }

export const COLORS = ["#ff7f7f", "#ffbf7f", "#ffdf7f", "#ffff7f", "#bfff7f", "#7fff7f", "#7fffff", "#7fbfff", "#bf7fff", "#ff7fbf", "#cfcfcf"];
const DEFAULT_TIERS = [["S", "#ff7f7f"], ["A", "#ffbf7f"], ["B", "#ffdf7f"], ["C", "#ffff7f"], ["D", "#bfff7f"], ["F", "#7fbfff"]];

let counter = 0;
const newTierId = () => `t${Date.now().toString(36)}${(counter++).toString(36)}`;

export function freshState() {
  return { items: {}, pool: [], tiers: DEFAULT_TIERS.map(([name, color]) => ({ id: newTierId(), name, color, items: [] })) };
}

export const isTierState = (s) => !!s && typeof s.items === "object" && Array.isArray(s.pool) && Array.isArray(s.tiers);

export const allPlaced = (state) => [...state.pool, ...state.tiers.flatMap((t) => t.items)];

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
      const s = removeEverywhere(state, action.id);
      if (action.to === "pool") return { ...s, pool: insert(s.pool, action.id, action.before) };
      return { ...s, tiers: s.tiers.map((t) => (t.id === action.to ? { ...t, items: insert(t.items, action.id, action.before) } : t)) };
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
        };
      }
      const placed = new Set(allPlaced(state));
      const added = [...new Set(action.list.map((a) => a.id))].filter((id) => !placed.has(id));
      return { ...state, items, pool: [...state.pool, ...added] };
    }

    case "covers": {
      // action: { covers: { [id]: {img, title} } }
      const items = { ...state.items };
      for (const [id, c] of Object.entries(action.covers)) {
        const it = items[id];
        if (!it) continue;
        items[id] = { ...it, img: it.img || c.img, title: it.title.startsWith("#") && c.title ? c.title : it.title };
      }
      return { ...state, items };
    }

    case "addTier":
      return { ...state, tiers: [...state.tiers, { id: newTierId(), name: "New", color: COLORS[state.tiers.length % COLORS.length], items: [] }] };

    case "renameTier":
      return { ...state, tiers: state.tiers.map((t) => (t.id === action.id ? { ...t, name: action.name } : t)) };

    case "recolorTier":
      return {
        ...state,
        tiers: state.tiers.map((t) => (t.id === action.id ? { ...t, color: COLORS[(COLORS.indexOf(t.color) + 1) % COLORS.length] } : t)),
      };

    case "moveTier": {
      const i = state.tiers.findIndex((t) => t.id === action.id);
      const j = i + action.dir;
      if (i < 0 || j < 0 || j >= state.tiers.length) return state;
      const tiers = [...state.tiers];
      [tiers[i], tiers[j]] = [tiers[j], tiers[i]];
      return { ...state, tiers };
    }

    case "deleteTier": {
      const t = state.tiers.find((x) => x.id === action.id);
      if (!t) return state;
      return { ...state, pool: [...t.items, ...state.pool], tiers: state.tiers.filter((x) => x.id !== action.id) };
    }

    case "unrankAll":
      return { ...state, pool: [...state.pool, ...state.tiers.flatMap((t) => t.items)], tiers: state.tiers.map((t) => ({ ...t, items: [] })) };

    case "autoScore": {
      // 10 -> top tier, 1 -> bottom tier; unscored shows stay unranked
      const n = state.tiers.length;
      if (!n) return state;
      const tiers = state.tiers.map((t) => ({ ...t, items: [] }));
      const pool = [];
      for (const id of allPlaced(state)) {
        const s = state.items[id]?.score || 0;
        if (!s) { pool.push(id); continue; }
        const idx = Math.min(n - 1, Math.max(0, Math.round(((10 - s) / 9) * (n - 1))));
        tiers[idx].items.push(id);
      }
      tiers.forEach((t) => t.items.sort((a, b) => (state.items[b]?.score || 0) - (state.items[a]?.score || 0)));
      return { ...state, tiers, pool };
    }

    case "clear":
      return freshState();

    default:
      return state;
  }
}

const KEY = "mal-tierlist-v1"; // same key as the earlier version, so existing tier lists carry over

export function loadLocal() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    return isTierState(s) ? s : null;
  } catch {
    return null;
  }
}

export function saveLocal(state) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage unavailable */ }
}

export function loadPref(name, fallback = "") {
  try { return localStorage.getItem(`${KEY}-${name}`) ?? fallback; } catch { return fallback; }
}

export function savePref(name, value) {
  try { localStorage.setItem(`${KEY}-${name}`, value); } catch { /* storage unavailable */ }
}
