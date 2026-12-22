// Workspace reducer: the tier list, its undo/redo, and the shelves.
import { LIMITS, newId, newList, sanitizeItem, sanitizePrefs, sanitizeSame, sanitizeWatch, combineLists, isSyncedPref } from '../../shared/schema.js';
import { activityDiff, tierReducer } from './tierState.js';
import { stamp } from './milestones.js';

// Applies a MAL patch, dating any episode milestone it passes.
const patched = (item, patch, now) => {
  const next = { ...item, ...patch };
  const marks = stamp(item, next, now);
  if (marks) next.marks = marks; else delete next.marks;
  return next;
};

// Episodes watched since the last known progress, for Anime Wrapped.
const episodeEvent = (item, next, now) => {
  const n = Number.isInteger(item.progress) && Number.isInteger(next.progress) ? next.progress - item.progress : 0;
  return n > 0 ? { t: now, k: 'e', id: item.id, n } : null;
};
const logged = (activity, events) => (events.length ? [...(activity ?? []), ...events].slice(-LIMITS.activity) : activity);

// The previous name stays searchable.
const retitle = (item, title) => ({ title, altTitles: [...new Set([item.title, ...(item.altTitles ?? [])])].filter((t) => t !== title).slice(0, 10) });

export const HISTORY = 100;
export const initState = (ws) => ({ ws, history: {} });

const snap = (l) => ({ items: l.items, pool: l.pool, tiers: l.tiers, excluded: l.excluded, same: l.same });

function commit(list, next, now) {
  const events = activityDiff(list, next, now);
  return { ...next, updatedAt: now, activity: events.length ? [...(list.activity ?? []), ...events].slice(-LIMITS.activity) : list.activity };
}

// Restore placement from a snapshot, but keep metadata fetched since (covers, genres).
function restore(list, s) {
  const items = Object.fromEntries(Object.entries(s.items).map(([id, it]) => [id, { ...it, ...pickMeta(list.items[id]) }]));
  const { same: _kept, ...rest } = list;
  return { ...rest, items, pool: s.pool, tiers: s.tiers, excluded: s.excluded, ...(s.same?.length ? { same: s.same } : {}) };
}
const META = ['status', 'score', 'img', 'genres', 'year', 'format', 'studio', 'altTitles', 'members', 'alPopularity'];
const pickMeta = (it = {}) => Object.fromEntries(META.filter((k) => it[k] !== undefined).map((k) => [k, it[k]]));

const putList = (ws, list) => ({ ...ws, lists: { ...ws.lists, [list.id]: list } });

/**
 * Plan to Watch lives on the watch-later shelf, not on a board. A show that is set back to it while still
 * unranked leaves the board and goes to the shelf, as if it had only ever been saved. A ranked one stays put.
 */
function shelve(state, now) {
  const { ws } = state;
  let lists = null;
  let watchlist = null;
  let deleted = null;
  for (const l of Object.values(ws.lists)) {
    const back = l.pool.filter((id) => l.items[id]?.status === 'plan_to_watch'
      && /^\d{1,8}$/.test(id) && (ws.watchlist[id] || Object.keys(watchlist ?? ws.watchlist).length < LIMITS.watchlist));
    if (!back.length) continue;
    lists ??= { ...ws.lists };
    watchlist ??= { ...ws.watchlist };
    deleted ??= { ...ws.deleted };
    const items = { ...l.items };
    for (const id of back) {
      const it = items[id];
      delete items[id];
      if (watchlist[id]) continue;
      watchlist[id] = sanitizeWatch({ title: it.title, img: it.img, format: it.format, year: it.year, en: it.en, at: now }, id);
      delete deleted[`w_${id}`];
    }
    const { same, ...rest } = l;
    const kept = sanitizeSame(same, items);
    lists[l.id] = { ...rest, ...(kept.length ? { same: kept } : {}), items, pool: l.pool.filter((id) => items[id]), updatedAt: now };
  }
  return lists ? { ...state, ws: { ...ws, lists, watchlist, deleted } } : state;
}

export function storeReducer(state, action, now = Date.now()) {
  return shelve(reduceStore(state, action, now), now);
}

function reduceStore(state, action, now) {
  const { ws, history } = state;
  const list = ws.lists[action.listId];
  switch (action.type) {
    case 'board': {
      if (!list) return state;
      const next = tierReducer(list, action.action, now);
      if (next === list) return state;
      const past = [...(history[list.id]?.past ?? []), snap(list)].slice(-HISTORY);
      return { ws: putList(ws, commit(list, next, now)), history: { ...history, [list.id]: { past, future: [] } } };
    }
    case 'undo':
    case 'redo': {
      const h = history[action.listId];
      const [from, to] = action.type === 'undo' ? ['past', 'future'] : ['future', 'past'];
      if (!list || !h?.[from].length) return state;
      const target = h[from][h[from].length - 1];
      return {
        ws: putList(ws, commit(list, restore(list, target), now)),
        history: { ...history, [list.id]: { [from]: h[from].slice(0, -1), [to]: [...h[to], snap(list)] } },
      };
    }
    case 'recheckTitles': { // once, when the way English names are found improves
      const drop = ({ en, ...rest }) => rest;
      const each = (map) => Object.fromEntries(Object.entries(map).map(([k, v]) => [k, drop(v)]));
      return { ws: { ...ws, watchlist: each(ws.watchlist), lists: Object.fromEntries(Object.entries(ws.lists).map(([k, l]) => [k, { ...l, items: each(l.items) }])) }, history };
    }
    case 'titles': { // English names looked up for saved shows ({ id: title or '' }): not undoable
      const lists = { ...ws.lists };
      const fix = (it) => ({ ...it, ...(action.byId[it.id] && action.byId[it.id] !== it.title && retitle(it, action.byId[it.id])), en: true });
      let changed = false;
      for (const l of Object.values(ws.lists)) {
        const found = Object.values(l.items).filter((i) => !i.en && i.id in action.byId);
        if (!found.length) continue;
        lists[l.id] = { ...l, items: { ...l.items, ...Object.fromEntries(found.map((i) => [i.id, fix(i)])) }, updatedAt: now };
        changed = true;
      }
      const watchlist = { ...ws.watchlist };
      for (const w of Object.values(ws.watchlist)) {
        if (w.en || !(w.id in action.byId)) continue;
        const { altTitles, ...entry } = fix(w);
        watchlist[w.id] = entry;
        changed = true;
      }
      return changed ? { ws: { ...ws, lists, watchlist }, history } : state;
    }
    case 'meta': { // covers and other fetched details: not undoable
      if (!list) return state;
      const items = { ...list.items };
      let changed = false;
      for (const [id, meta] of Object.entries(action.metaById)) if (items[id]) { items[id] = { ...items[id], ...meta }; changed = true; }
      return changed ? { ws: putList(ws, { ...list, items, updatedAt: now }), history } : state;
    }
    case 'malEntry': { // MAL status/score: the same show in every list, never undoable
      const lists = { ...ws.lists };
      let changed = false;
      for (const [listId, patch] of Object.entries(action.byList)) {
        const l = lists[listId];
        const item = l?.items[action.id];
        if (!item || !Object.entries(patch).some(([k, v]) => item[k] !== v)) continue;
        const next = patched(item, patch, now);
        const ev = episodeEvent(item, next, now);
        lists[listId] = { ...l, items: { ...l.items, [action.id]: next }, updatedAt: now, activity: logged(l.activity, ev ? [ev] : []) };
        changed = true;
      }
      return changed ? { ws: { ...ws, lists }, history } : state;
    }
    case 'malSync': { // the MyAnimeList list as loaded from MAL: not undoable, never moves a ranked show
      const incoming = new Map(action.items.map((i) => [i.id, sanitizeItem(i, i.id)]).filter(([, v]) => v));
      const skip = new Set(action.skip);
      const lists = { ...ws.lists };
      let nextHistory = history;
      let changed = false;
      for (const l of Object.values(ws.lists)) {
        const items = { ...l.items };
        let touched = false;
        const watchedEvents = [];
        for (const [id, it] of Object.entries(items)) {
          const mal = incoming.get(id);
          if (!mal || skip.has(id)) continue;
          const patch = { status: mal.status, score: mal.score, ...(!it.img && mal.img && { img: mal.img }), ...(mal.en && it.title !== mal.title && retitle(it, mal.title)),
            ...(mal.progress !== undefined && { progress: mal.progress }), ...(mal.episodes && { episodes: mal.episodes }),
            ...(mal.started && { started: mal.started }), ...(mal.finished && { finished: mal.finished }), ...(mal.rewatched && { rewatched: mal.rewatched }) };
          if (Object.entries(patch).some(([k, v]) => k !== 'altTitles' && it[k] !== v)) {
            items[id] = patched(it, patch, now);
            const ev = episodeEvent(it, items[id], now);
            if (ev) watchedEvents.push(ev);
            touched = true;
          }
        }
        const statuses = action.targets[l.id];
        const added = [];
        if (statuses) {
          const excluded = new Set(l.excluded);
          let room = LIMITS.items - Object.keys(items).length;
          for (const [id, mal] of incoming) {
            if (room <= 0) break;
            if (items[id] || excluded.has(id) || skip.has(id) || mal.status === 'plan_to_watch' || !statuses.includes(mal.status)) continue;
            items[id] = patched({ ...mal, progress: undefined }, { progress: mal.progress }, now);
            items[id].addedAt = now;
            added.push(id);
            room -= 1;
          }
        }
        if (!touched && !added.length) continue;
        lists[l.id] = { ...l, items, pool: [...l.pool, ...added], updatedAt: now, activity: logged(l.activity, watchedEvents) };
        changed = true;
        if (added.length && history[l.id]) {
          // Undoing an earlier move must not throw the newly loaded shows away.
          const fresh = Object.fromEntries(added.map((id) => [id, items[id]]));
          const grow = (s) => ({ ...s, items: { ...s.items, ...fresh }, pool: [...s.pool, ...added.filter((id) => !s.items[id])] });
          nextHistory = { ...nextHistory, [l.id]: { past: history[l.id].past.map(grow), future: history[l.id].future.map(grow) } };
        }
      }
      // Plan to Watch belongs on the watch-later shelf, not on a board.
      const watchlist = { ...ws.watchlist };
      for (const [id, mal] of incoming) {
        if (skip.has(id)) continue;
        if (mal.en && watchlist[id] && watchlist[id].title !== mal.title) { watchlist[id] = { ...watchlist[id], title: mal.title, en: true }; changed = true; }
        if (mal.status !== 'plan_to_watch' || watchlist[id] || ws.deleted[`w_${id}`] || Object.keys(watchlist).length >= LIMITS.watchlist) continue;
        const entry = sanitizeWatch({ title: mal.title, img: mal.img, en: mal.en, at: now }, id);
        if (entry) { watchlist[id] = entry; changed = true; }
      }
      return changed ? { ws: { ...ws, lists, watchlist }, history: nextHistory } : state;
    }
    case 'restoreRemoved': // the next load from MyAnimeList adds them again
      return list?.excluded?.length ? { ws: putList(ws, { ...list, excluded: [], updatedAt: now }), history } : state;
    case 'settings':
      return list ? { ws: putList(ws, { ...list, settings: { ...list.settings, ...action.patch }, updatedAt: now }), history } : state;
    case 'addShows': { // imported or restored data joins the one list
      if (!list || !action.lists.length) return state;
      return { ws: putList(ws, { ...combineLists(list, action.lists), updatedAt: now }), history: { ...history, [list.id]: undefined } };
    }
    case 'saveTemplate': {
      const name = action.name.trim().slice(0, LIMITS.tierName);
      if (!list || !name || Object.keys(ws.templates).length >= LIMITS.templates) return state;
      const id = newId();
      const tiers = list.tiers.map((t) => ({ name: t.name, color: t.color }));
      return { ws: { ...ws, templates: { ...ws.templates, [id]: { id, name, tiers } } }, history };
    }
    case 'deleteTemplate': {
      if (!ws.templates[action.id]) return state;
      const templates = { ...ws.templates };
      delete templates[action.id];
      return { ws: { ...ws, templates, deleted: { ...ws.deleted, [action.id]: now } }, history };
    }
    case 'watch':
    case 'dismiss': {
      const [key, prefix, max] = action.type === 'watch' ? ['watchlist', 'w_', LIMITS.watchlist] : ['dismissed', 'd_', LIMITS.dismissed];
      const { id } = action;
      const map = { ...ws[key] };
      const deleted = { ...ws.deleted };
      if (action.remove) {
        if (!map[id]) return state;
        delete map[id];
        deleted[prefix + id] = now;
      } else {
        if (map[id] || Object.keys(map).length >= max) return state;
        const s = action.show;
        map[id] = key === 'watchlist' ? sanitizeWatch({ title: s.title, img: s.img, format: s.format, year: s.year, at: now }, id) : now;
        if (!map[id]) return state;
        delete deleted[prefix + id];
      }
      return { ws: { ...ws, [key]: map, deleted }, history };
    }
    case 'pref': { // a device preference that follows the account; never part of undo
      if (!isSyncedPref(action.key) || typeof action.value !== 'string' || action.value.length > LIMITS.prefValue) return state;
      if (ws.prefs?.[action.key]?.v === action.value) return state;
      return { ws: { ...ws, prefs: sanitizePrefs({ ...ws.prefs, [action.key]: { v: action.value, t: now } }) }, history };
    }
    case 'replace': { // result of a sync merge: history survives only for unchanged lists
      const keep = Object.fromEntries(Object.entries(history).filter(([id]) => action.ws.lists[id]?.updatedAt === ws.lists[id]?.updatedAt));
      return { ws: action.ws, history: keep };
    }
    default: return state;
  }
}
