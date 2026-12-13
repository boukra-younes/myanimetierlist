// The app's state: a workspace of tier lists, which one is open, and per-list undo/redo history.
// Board edits go through tierReducer (tierState.js); this file adds list management and history around it.
import { appendActivity, diffActivity } from "../../shared/activity.js";
import { tierReducer } from "./tierState.js";
import {
  DEFAULT_TITLE, LIMITS, createList, createWorkspace, isBackground, newListId, newTierId, pickBoard, sanitizeTemplate, sanitizeWatchEntry, sortedListIds,
} from "../../shared/schema.js";

export const HISTORY_LIMIT = 100;
export const COALESCE_MS = 1000; // typing a tier name is one undo step, not one per keystroke
const COALESCE_TYPES = new Set(["renameTier"]);
const EMPTY_HIST = { past: [], future: [], last: null };

/* ---------- comparing boards, so no-op actions don't pollute history ---------- */
const arrEq = (a, b) => a === b || (a.length === b.length && a.every((v, i) => v === b[i]));
function itemsEq(a, b) {
  if (a === b) return true;
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => {
    const x = a[k], y = b[k];
    if (x === y) return true;
    if (!x || !y) return false;
    return Object.keys({ ...x, ...y }).every((f) => (Array.isArray(x[f]) && Array.isArray(y[f]) ? arrEq(x[f], y[f]) : x[f] === y[f]));
  });
}
export function boardsEqual(a, b) {
  if (a === b) return true;
  return itemsEq(a.items, b.items) && arrEq(a.pool, b.pool) && a.tiers.length === b.tiers.length &&
    a.tiers.every((t, i) => { const u = b.tiers[i]; return t === u || (t.id === u.id && t.name === u.name && t.color === u.color && !t.locked === !u.locked && arrEq(t.items, u.items)); });
}

/* ---------- helpers ---------- */
// updatedAt must strictly increase on every edit: it is how sync notices changes and picks the newer copy.
const stamp = (list, now) => ({ ...list, updatedAt: Math.max(now ?? Date.now(), (list.updatedAt || 0) + 1) });
const withList = (state, list) => ({ ...state, ws: { ...state.ws, lists: { ...state.ws.lists, [list.id]: list } } });
const withHist = (state, id, h) => ({ ...state, hist: { ...state.hist, [id]: h } });
const dropHist = (hist, id) => { const { [id]: _gone, ...rest } = hist; return rest; };
const listCount = (state) => Object.keys(state.ws.lists).length;

export function initStore(ws = createWorkspace(), preferredActive) {
  const ids = sortedListIds(ws);
  return { ws, activeId: ws.lists[preferredActive] ? preferredActive : ids[0], hist: {} };
}

export const activeList = (state) => state.ws.lists[state.activeId];
export const listsInOrder = (state) => sortedListIds(state.ws).map((id) => state.ws.lists[id]);
export function historyInfo(state) {
  const h = state.hist[state.activeId];
  return { canUndo: !!h && h.past.length > 0, canRedo: !!h && h.future.length > 0 };
}

const meta = (v, max, fallback) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : fallback);

function baseReducer(state, action) {
  const now = action.now;
  switch (action.type) {
    /* ----- editing the open list ----- */
    case "board": {
      const list = activeList(state);
      const act = { at: now ?? Date.now(), ...action.action };
      const before = pickBoard(list);
      const next = tierReducer(before, act);
      if (boardsEqual(before, next)) return state;

      if (act.type === "covers" || act.type === "setMal") {
        // Cover art and MyAnimeList status/score changes are not board edits: undoing must neither take images away nor
        // quietly disagree with what was already saved on MyAnimeList, so they are applied to every history step too.
        const patch = (b) => tierReducer(b, act);
        const h = state.hist[list.id];
        const out = withList(state, stamp({ ...list, ...next }, now));
        return h ? withHist(out, list.id, { ...h, past: h.past.map(patch), future: h.future.map(patch) }) : out;
      }

      const h = state.hist[list.id] || EMPTY_HIST;
      const at = now ?? Date.now();
      const key = COALESCE_TYPES.has(act.type) ? `${act.type}:${act.id}` : null;
      const merge = !!key && h.last?.key === key && at - h.last.at < COALESCE_MS;
      const past = merge ? h.past : [...h.past, before].slice(-HISTORY_LIMIT);
      return withHist(withList(state, stamp({ ...list, ...next }, now)), list.id, { past, future: [], last: key ? { key, at } : null });
    }

    case "undo":
    case "redo": {
      const list = activeList(state);
      const h = state.hist[list.id];
      const undo = action.type === "undo";
      const from = h && (undo ? h.past : h.future);
      if (!from?.length) return state;
      const target = from[undo ? from.length - 1 : 0];
      const cur = pickBoard(list);
      const nh = undo
        ? { past: h.past.slice(0, -1), future: [cur, ...h.future].slice(0, HISTORY_LIMIT), last: null }
        : { past: [...h.past, cur].slice(-HISTORY_LIMIT), future: h.future.slice(1), last: null };
      return withHist(withList(state, stamp({ ...list, ...target }, now)), list.id, nh);
    }

    case "settings": {
      const list = activeList(state);
      const settings = { ...list.settings };
      for (const k of ["titles", "scores", "compact"]) if (typeof action.patch?.[k] === "boolean") settings[k] = action.patch[k];
      if (isBackground(action.patch?.bg)) settings.bg = action.patch.bg;
      if (["titles", "scores", "compact", "bg"].every((k) => (settings[k] || false) === (list.settings[k] || false))) return state;
      return withList(state, stamp({ ...list, settings }, now));
    }

    /* ----- managing lists ----- */
    case "createList": {
      if (listCount(state) >= LIMITS.lists) return state;
      const list = createList({ id: action.id, title: meta(action.title, LIMITS.title, DEFAULT_TITLE), description: meta(action.description, LIMITS.description, ""), now: now ?? Date.now() });
      return { ...withList(state, list), activeId: list.id };
    }

    case "importLists": {
      // Always adds NEW lists (fresh ids), so importing can never overwrite anything.
      const t = now ?? Date.now();
      const room = LIMITS.lists - listCount(state);
      const fresh = (action.lists || []).slice(0, Math.max(0, room)).map((l) => ({ ...l, id: newListId(), visibility: "private", createdAt: t, updatedAt: t }));
      const templates = { ...state.ws.templates };
      for (const t of action.templates || []) if (Object.keys(templates).length < LIMITS.templates && !templates[t.id]) templates[t.id] = t;
      if (!fresh.length) return state;
      const lists = { ...state.ws.lists };
      for (const l of fresh) lists[l.id] = l;
      // the watchlist and dismissals are only ever added to
      const watchlist = { ...state.ws.watchlist };
      for (const raw of action.watchlist || []) {
        const e = sanitizeWatchEntry(raw);
        if (e && !watchlist[e.id] && Object.keys(watchlist).length < LIMITS.watchlist) watchlist[e.id] = { ...e, addedAt: t };
      }
      const dismissed = { ...state.ws.dismissed };
      for (const id of Object.keys(action.dismissed || {})) if (!dismissed[id] && Object.keys(dismissed).length < LIMITS.dismissed) dismissed[id] = t;
      const extras = Object.fromEntries(Object.entries({ templates, watchlist, dismissed }).filter(([, v]) => Object.keys(v).length));
      return { ...state, ws: { ...state.ws, lists, ...extras }, activeId: fresh[0].id };
    }

    case "updateListMeta": {
      const list = state.ws.lists[action.id];
      if (!list) return state;
      const title = meta(action.title, LIMITS.title, list.title);
      const description = typeof action.description === "string" ? action.description.trim().slice(0, LIMITS.description) : list.description;
      if (title === list.title && description === list.description) return state;
      return withList(state, stamp({ ...list, title, description }, now));
    }

    case "duplicateList": {
      const src = state.ws.lists[action.id];
      if (!src || listCount(state) >= LIMITS.lists) return state;
      const t = now ?? Date.now();
      const copy = { ...src, id: action.newId || newListId(), title: `${src.title} (copy)`.slice(0, LIMITS.title), visibility: "private", createdAt: t, updatedAt: t, settings: { ...src.settings } };
      return { ...withList(state, copy), activeId: copy.id };
    }

    case "deleteList": {
      const list = state.ws.lists[action.id];
      if (!list) return state;
      const order = sortedListIds(state.ws);
      const { [action.id]: _gone, ...rest } = state.ws.lists;
      const t = now ?? Date.now();
      if (!Object.keys(rest).length) { const f = createList({ now: t }); rest[f.id] = f; } // there is always at least one list
      const ws = { ...state.ws, lists: rest, deleted: { ...state.ws.deleted, [action.id]: Math.max(t, list.updatedAt + 1) } };
      let activeId = state.activeId;
      if (activeId === action.id) {
        const i = order.indexOf(action.id);
        activeId = order.slice(i + 1).concat(order.slice(0, i).reverse()).find((id) => rest[id]) || sortedListIds(ws)[0];
      }
      return { ws, activeId, hist: dropHist(state.hist, action.id) };
    }

    case "saveTemplate": {
      if (Object.keys(state.ws.templates || {}).length >= LIMITS.templates) return state;
      const template = sanitizeTemplate({ id: action.id || `tp${newTierId()}`, name: action.name, createdAt: now ?? Date.now(), tiers: activeList(state).tiers });
      if (!template) return state;
      return { ...state, ws: { ...state.ws, templates: { ...state.ws.templates, [template.id]: template } } };
    }

    case "deleteTemplate": {
      if (!state.ws.templates?.[action.id]) return state;
      const { [action.id]: _gone, ...templates } = state.ws.templates;
      return { ...state, ws: { ...state.ws, templates, deleted: { ...state.ws.deleted, [action.id]: now ?? Date.now() } } };
    }

    /* ----- watchlist and dismissed recommendations (not part of any one list, so not on the undo stack) ----- */
    case "watch": {
      const t = now ?? Date.now();
      const id = action.entry?.id;
      if (state.ws.watchlist?.[id] || Object.keys(state.ws.watchlist || {}).length >= LIMITS.watchlist) return state;
      // must be later than any earlier removal, or sync would remove it again
      const entry = sanitizeWatchEntry({ ...action.entry, addedAt: Math.max(t, (state.ws.deleted[`w_${id}`] || 0) + 1) });
      return entry ? { ...state, ws: { ...state.ws, watchlist: { ...state.ws.watchlist, [entry.id]: entry } } } : state;
    }

    case "unwatch": {
      const entry = state.ws.watchlist?.[action.id];
      if (!entry) return state;
      const { [action.id]: _gone, ...watchlist } = state.ws.watchlist;
      const deleted = { ...state.ws.deleted, [`w_${action.id}`]: Math.max(now ?? Date.now(), entry.addedAt) };
      return { ...state, ws: { ...state.ws, watchlist, deleted } };
    }

    case "dismiss": {
      const id = String(action.id);
      if (state.ws.dismissed?.[id]) return state;
      const t = Math.max(now ?? Date.now(), (state.ws.deleted[`d_${id}`] || 0) + 1);
      return { ...state, ws: { ...state.ws, dismissed: { ...state.ws.dismissed, [id]: t } } };
    }

    case "restoreDismissed": {
      const dismissed = { ...state.ws.dismissed };
      const deleted = { ...state.ws.deleted };
      const ids = (action.ids ?? Object.keys(dismissed)).map(String).filter((id) => dismissed[id]);
      if (!ids.length) return state;
      for (const id of ids) {
        deleted[`d_${id}`] = Math.max(now ?? Date.now(), dismissed[id]);
        delete dismissed[id];
      }
      return { ...state, ws: { ...state.ws, dismissed, deleted } };
    }

    case "switchList":
      return state.ws.lists[action.id] && action.id !== state.activeId ? { ...state, activeId: action.id } : state;

    case "replaceWorkspace": {
      // Used after loading/merging with the account. Undo history is kept only for lists that didn't change.
      let ws = action.ws;
      if (!Object.keys(ws.lists).length) { const f = createList({ now: now ?? Date.now() }); ws = { ...ws, lists: { [f.id]: f } }; }
      const hist = {};
      for (const [id, h] of Object.entries(state.hist)) {
        if (ws.lists[id] && state.ws.lists[id]?.updatedAt === ws.lists[id].updatedAt) hist[id] = h;
      }
      return { ws, hist, activeId: ws.lists[state.activeId] ? state.activeId : sortedListIds(ws)[0] };
    }

    default:
      return state;
  }
}

const TRACKED = new Set(["board", "undo", "redo"]);

/** The reducer plus a record of which shows changed tier (see activity.js). Only board edits are recorded. */
export function storeReducer(state, action) {
  const next = baseReducer(state, action);
  if (next === state || !TRACKED.has(action.type)) return next;
  const before = state.ws.lists[state.activeId];
  const after = next.ws.lists[next.activeId];
  if (!before || !after || before.id !== after.id || before === after) return next;
  const events = diffActivity(before, after, action.now ?? Date.now());
  if (!events.length) return next;
  return withList(next, { ...after, activity: appendActivity(after.activity, events) });
}
