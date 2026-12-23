// Data model v2, used by both the browser and the server functions.
export const LIMITS = {
  lists: 50, items: 5000, tiers: 30, title: 120, description: 500, itemTitle: 300, tierName: 40,
  url: 500, watchlist: 5000, dismissed: 2000, templates: 20, tombstones: 2000, activity: 4000,
  same: 1000, sameSize: 2, prefs: 120, prefValue: 30000, prefsBytes: 300000, workspaceBytes: 6 * 1024 * 1024, importBytes: 8 * 1024 * 1024,
};
export const TOMBSTONE_TTL = 90 * 24 * 3600 * 1000;
export const STATUSES = ['watching', 'completed', 'on_hold', 'dropped', 'plan_to_watch'];
export const STATUS_LABELS = { watching: 'Watching', completed: 'Completed', on_hold: 'On-Hold', dropped: 'Dropped', plan_to_watch: 'Plan to Watch' };
export const PALETTE = ['#ff7f7f', '#ffbf7f', '#ffdf7f', '#ffff7f', '#bfff7f', '#7fff7f', '#7fffff', '#7fbfff', '#7f7fff', '#ff7fff', '#cfcfcf'];
export const DEFAULT_TIERS = [['S', '#ff7f7f'], ['A', '#ffbf7f'], ['B', '#ffdf7f'], ['C', '#ffff7f'], ['D', '#bfff7f'], ['F', '#7fbfff']];
export const DEFAULT_TITLE = 'My Anime Rankings';
export const DENSITIES = ['compact', 'normal', 'comfy'];

// Preferences and small personal state that follow the account instead of staying on one device.
// A value is { v: text, t: when it was set }; the newest wins when devices merge.
const PREF_KEY = /^(?:lib-(?:series|sort|view)|discover-view|season-view|ep-view|ep-spoilers|cup-(?:format|series|seeding|kind)|image-(?:theme|kind)|collections|alerts|play-game|swipe-(?:deck|ask)|swiped|skipped|champions|goals|favourites|searches|daily|queue|seq-(?:seen|skip)|blind-best|hl-best|ep-best|guess-best-[a-z]{1,12}|tournament:[A-Za-z0-9_-]{1,40})$/;
export const isSyncedPref = (key) => typeof key === 'string' && PREF_KEY.test(key);

export class SchemaError extends Error {}

const ID = /^[A-Za-z0-9_-]{1,40}$/;
const DATE = /^(19|20)\d\d(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

export const newId = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36);

export function newList(title = DEFAULT_TITLE, now = Date.now()) {
  return {
    version: 2, id: newId(), title: title.slice(0, LIMITS.title) || DEFAULT_TITLE, description: '', visibility: 'private',
    createdAt: now, updatedAt: now, settings: { titles: true, scores: true, density: 'normal' },
    items: {}, pool: [], activity: [],
    tiers: DEFAULT_TIERS.map(([name, color]) => ({ id: newId(), name, color, items: [] })),
  };
}

export function emptyWorkspace() {
  const list = newList();
  return { version: 2, lists: { [list.id]: list }, deleted: {}, templates: {}, watchlist: {}, dismissed: {}, prefs: {} };
}

// ---- forgiving sanitiser (old or imported data) ----
const str = (v, max, fallback = '') => (typeof v === 'string' ? v.slice(0, max) : fallback);
const num = (v, fallback) => (Number.isFinite(v) ? v : fallback);

export function sanitizeItem(raw, key) {
  if (!isObj(raw)) return null;
  const id = String(raw.id ?? key);
  if (!ID.test(id)) return null;
  const item = {
    id, title: str(raw.title, LIMITS.itemTitle, `#${id}`) || `#${id}`,
    status: STATUSES.includes(raw.status) ? raw.status : 'completed',
    score: Math.min(10, Math.max(0, Math.round(num(raw.score, 0)))),
  };
  if (typeof raw.img === 'string' && /^https:\/\//.test(raw.img) && raw.img.length <= LIMITS.url) item.img = raw.img;
  if (Array.isArray(raw.genres)) item.genres = raw.genres.filter((g) => typeof g === 'string').slice(0, 20).map((g) => g.slice(0, 40));
  if (Array.isArray(raw.altTitles)) item.altTitles = raw.altTitles.filter((g) => typeof g === 'string').slice(0, 10).map((g) => g.slice(0, LIMITS.itemTitle));
  for (const k of ['format', 'studio']) if (typeof raw[k] === 'string') item[k] = raw[k].slice(0, 80);
  for (const k of ['year', 'members', 'alPopularity', 'addedAt', 'rankedAt']) if (Number.isFinite(raw[k])) item[k] = raw[k];
  // Episodes watched, the episode count, and when each milestone was passed (0 = before it was tracked).
  for (const k of ['progress', 'episodes']) if (Number.isInteger(raw[k]) && raw[k] >= 0 && raw[k] <= 5000) item[k] = raw[k];
  if (isObj(raw.marks)) {
    const marks = Object.entries(raw.marks).filter(([k, t]) => /^\d{1,4}$/.test(k) && Number.isFinite(t)).slice(0, 60);
    if (marks.length) item.marks = Object.fromEntries(marks);
  }
  // When the person started and finished it, as MyAnimeList or AniList has it ('YYYY', 'YYYY-MM' or 'YYYY-MM-DD').
  for (const k of ['started', 'finished']) if (typeof raw[k] === 'string' && DATE.test(raw[k])) item[k] = raw[k];
  if (Number.isInteger(raw.rewatched) && raw.rewatched > 0 && raw.rewatched <= 999) item.rewatched = raw.rewatched;
  if (raw.en === true) item.en = true; // the title has been checked for an English name
  return item;
}

export function sanitizeTemplate(raw, key) {
  if (!isObj(raw) || !ID.test(key) || !Array.isArray(raw.tiers)) return null;
  const tiers = raw.tiers.filter(isObj).slice(0, LIMITS.tiers)
    .map((t) => ({ name: str(t.name, LIMITS.tierName, '?') || '?', color: COLOR.test(t.color) ? t.color : '#cfcfcf' }));
  return tiers.length ? { id: key, name: str(raw.name, LIMITS.tierName) || 'Template', tiers } : null;
}

export function sanitizeWatch(raw, key) {
  if (!isObj(raw) || !/^\d{1,8}$/.test(key)) return null;
  const entry = { id: key, title: str(raw.title, LIMITS.itemTitle) || `#${key}`, at: num(raw.at, 0) };
  if (typeof raw.img === 'string' && raw.img.startsWith('https://') && raw.img.length <= LIMITS.url) entry.img = raw.img;
  if (typeof raw.format === 'string') entry.format = raw.format.slice(0, 80);
  if (Number.isFinite(raw.year)) entry.year = raw.year;
  if (raw.en === true) entry.en = true;
  return entry;
}

export function sanitizeList(raw, now = Date.now()) {
  if (!isObj(raw)) return null;
  const items = {};
  for (const [key, value] of Object.entries(isObj(raw.items) ? raw.items : {}).slice(0, LIMITS.items)) {
    const item = sanitizeItem(value, key);
    if (item) items[item.id] = item;
  }
  // Every item lives in exactly one place: a tier or the pool.
  const seen = new Set();
  const take = (ids) => (Array.isArray(ids) ? ids : []).map(String).filter((id) => items[id] && !seen.has(id) && seen.add(id));
  const tierIds = new Set();
  let tiers = (Array.isArray(raw.tiers) ? raw.tiers : []).filter(isObj).slice(0, LIMITS.tiers).map((t) => {
    let id = typeof t.id === 'string' && ID.test(t.id) ? t.id : newId();
    if (tierIds.has(id)) id = newId();
    tierIds.add(id);
    const tier = { id, name: str(t.name, LIMITS.tierName, '?'), color: COLOR.test(t.color) ? t.color : '#cfcfcf', items: take(t.items) };
    if (t.locked) tier.locked = true;
    return tier;
  });
  if (!tiers.length) tiers = newList().tiers;
  const pool = take(raw.pool);
  pool.push(...take(Object.keys(items)));
  const s = isObj(raw.settings) ? raw.settings : {};
  const settings = {
    titles: s.titles !== false, scores: s.scores !== false,
    density: DENSITIES.includes(s.density) ? s.density : s.compact ? 'compact' : s.comfy ? 'comfy' : 'normal',
  };
  if (typeof s.background === 'string' && s.background.length <= 20) settings.background = s.background;
  if (typeof s.sync === 'boolean') settings.sync = s.sync; // keep this list filled from MyAnimeList
  if (Array.isArray(s.statuses)) settings.statuses = s.statuses.filter((x) => STATUSES.includes(x));
  if (s.series === true) settings.series = true; // one card per series on the board
  const same = sanitizeSame(raw.same, items);
  return {
    version: 2,
    id: typeof raw.id === 'string' && ID.test(raw.id) ? raw.id : newId(),
    title: str(raw.title, LIMITS.title) || DEFAULT_TITLE,
    description: str(raw.description, LIMITS.description),
    visibility: 'private',
    createdAt: num(raw.createdAt, now), updatedAt: num(raw.updatedAt, now),
    settings, items, pool, tiers,
    ...(isObj(raw.seriesTiers) ? { seriesTiers: sanitizeSeriesTiers(raw.seriesTiers, tiers, items) } : {}),
    ...(same.length ? { same } : {}),
    // Shows the person removed, so loading from MyAnimeList does not bring them back.
    excluded: (Array.isArray(raw.excluded) ? raw.excluded : []).map(String).filter((id) => ID.test(id) && !items[id]).slice(-LIMITS.items),
    activity: (Array.isArray(raw.activity) ? raw.activity : [])
      .filter((e) => isObj(e) && Number.isFinite(e.t) && (e.k === 'r' || e.k === 'u' || (e.k === 'e' && Number.isInteger(e.n) && e.n > 0 && e.n <= 5000)) && ID.test(String(e.id)))
      .slice(-LIMITS.activity),
  };
}

/**
 * Shows the person has said are the same item (a movie that remakes part of a series, an alternative version):
 * [[id, id], ...]. They sit next to each other and share a tier. Only shows still on the list are kept.
 */
export function sanitizeSame(raw, items) {
  const seen = new Set();
  const out = [];
  for (const group of Array.isArray(raw) ? raw : []) {
    if (!Array.isArray(group)) continue;
    const ids = [...new Set(group.map(String))].filter((id) => items[id] && !seen.has(id)).slice(0, LIMITS.sameSize);
    if (ids.length < 2) continue;
    ids.forEach((id) => seen.add(id));
    out.push(ids);
    if (out.length >= LIMITS.same) break;
  }
  return out;
}

/** Where each series sits on the one-card-per-series board: { tierId or 'pool': [member ids] }. */
export function sanitizeSeriesTiers(raw, tiers, items) {
  const known = new Set([...tiers.map((t) => t.id), 'pool']);
  const seen = new Set();
  const out = {};
  for (const [key, ids] of Object.entries(raw)) {
    if (!known.has(key) || !Array.isArray(ids)) continue;
    const kept = ids.map(String).filter((id) => items[id] && !seen.has(id) && seen.add(id));
    if (kept.length) out[key] = kept;
  }
  return out;
}

/** Known keys only, text values of a sensible size, the newest kept when there are too many or too much. */
export function sanitizePrefs(raw) {
  const out = {};
  let bytes = 0;
  const entries = Object.entries(isObj(raw) ? raw : {})
    .filter(([k, e]) => isSyncedPref(k) && isObj(e) && typeof e.v === 'string' && e.v.length <= LIMITS.prefValue && Number.isFinite(e.t))
    .sort((a, b) => b[1].t - a[1].t);
  for (const [k, e] of entries) {
    if (Object.keys(out).length >= LIMITS.prefs || bytes + e.v.length > LIMITS.prefsBytes) continue;
    out[k] = { v: e.v, t: e.t };
    bytes += e.v.length;
  }
  return out;
}

const pickMap = (raw, max, keep) => Object.fromEntries(Object.entries(isObj(raw) ? raw : {}).filter(([k, v]) => k.length <= 45 && keep(v)).slice(0, max));

export function pruneTombstones(deleted, now = Date.now()) {
  return Object.fromEntries(
    Object.entries(isObj(deleted) ? deleted : {})
      .filter(([k, t]) => k.length <= 45 && Number.isFinite(t) && now - t < TOMBSTONE_TTL)
      .sort((a, b) => b[1] - a[1]).slice(0, LIMITS.tombstones),
  );
}

/** Everything from `others` added to `main`. Where both place a show, `main` wins. */
export function combineLists(main, others) {
  const items = { ...main.items };
  const tiers = main.tiers.map((t) => ({ ...t, items: [...t.items] }));
  const ranked = new Set(tiers.flatMap((t) => t.items));
  const pool = new Set(main.pool);
  for (const other of others) {
    for (const [id, item] of Object.entries(other.items)) items[id] ??= item;
    for (const theirs of other.tiers) {
      const tier = tiers.find((t) => t.name.toLowerCase() === theirs.name.toLowerCase());
      for (const id of theirs.items) {
        if (!tier || ranked.has(id)) continue;
        tier.items.push(id);
        ranked.add(id);
        pool.delete(id);
      }
    }
  }
  for (const id of Object.keys(items)) if (!ranked.has(id)) pool.add(id);
  const all = [main, ...others];
  return sanitizeList({
    ...main, items, tiers, pool: [...pool],
    excluded: all.flatMap((l) => l.excluded ?? []),
    same: all.flatMap((l) => l.same ?? []),
    activity: all.flatMap((l) => l.activity ?? []).sort((a, b) => a.t - b.t),
    updatedAt: Math.max(...all.map((l) => l.updatedAt)) + 1,
  });
}

export function sanitizeWorkspace(raw, now = Date.now()) {
  const lists = {};
  for (const value of Object.values(isObj(raw?.lists) ? raw.lists : {}).slice(0, LIMITS.lists)) {
    const list = sanitizeList(value, now);
    if (list) lists[list.id] = list;
  }
  if (!Object.keys(lists).length) { const l = newList(DEFAULT_TITLE, now); lists[l.id] = l; }
  // One list per person. Older data with several is combined into the fullest one.
  const touched = Object.values(lists).filter((l) => !isPristine(l));
  const [main, ...others] = (touched.length ? touched : Object.values(lists).slice(0, 1))
    .sort((a, b) => Object.keys(b.items).length - Object.keys(a.items).length || a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  const absorbed = Object.fromEntries(others.map((l) => [l.id, Math.max(now, l.updatedAt)]));
  const one = others.length ? combineLists(main, others) : main;
  return {
    version: 2, lists: { [one.id]: one },
    deleted: pruneTombstones({ ...(isObj(raw?.deleted) ? raw.deleted : {}), ...absorbed }, now),
    templates: Object.fromEntries(Object.entries(isObj(raw?.templates) ? raw.templates : {})
      .map(([k, v]) => [k, sanitizeTemplate(v, k)]).filter(([, v]) => v).slice(0, LIMITS.templates)),
    watchlist: Object.fromEntries(Object.entries(isObj(raw?.watchlist) ? raw.watchlist : {})
      .map(([k, v]) => [k, sanitizeWatch(v, k)]).filter(([, v]) => v).slice(0, LIMITS.watchlist)),
    dismissed: pickMap(raw?.dismissed, LIMITS.dismissed, Number.isFinite),
    prefs: sanitizePrefs(raw?.prefs),
  };
}

/** Accepts a v2 workspace, a single v2 list or the first version's single list. Returns null if unrecognised. */
export function migrateAny(raw, now = Date.now()) {
  if (!isObj(raw)) return null;
  if (raw.version === 2 && isObj(raw.lists)) return sanitizeWorkspace(raw, now);
  if (isObj(raw.items) && Array.isArray(raw.tiers)) return sanitizeWorkspace({ lists: { a: raw } }, now);
  return null;
}

// ---- strict validator (server) ----
function need(cond, what) { if (!cond) throw new SchemaError(`invalid ${what}`); }
const isStr = (v, max) => typeof v === 'string' && v.length <= max;

function sameIsValid(l) {
  const seen = new Set();
  return l.same.every((g) => Array.isArray(g) && g.length >= 2 && g.length <= LIMITS.sameSize
    && g.every((id) => typeof id === 'string' && Object.hasOwn(l.items, id) && !seen.has(id) && seen.add(id)));
}

export function validateWorkspace(ws) {
  need(isObj(ws) && ws.version === 2 && isObj(ws.lists), 'workspace');
  const lists = Object.entries(ws.lists);
  need(lists.length <= LIMITS.lists, 'list count');
  for (const [key, l] of lists) {
    need(isObj(l) && ID.test(key) && l.id === key, 'list id');
    need(isStr(l.title, LIMITS.title) && isStr(l.description, LIMITS.description), 'list text');
    need(Number.isFinite(l.updatedAt) && Number.isFinite(l.createdAt), 'list dates');
    need(isObj(l.items) && isObj(l.settings) && Array.isArray(l.pool) && Array.isArray(l.tiers), 'list shape');
    need(l.tiers.length <= LIMITS.tiers, 'tier count');
    const items = Object.entries(l.items);
    need(items.length <= LIMITS.items, 'item count');
    for (const [id, it] of items) {
      need(isObj(it) && ID.test(id) && String(it.id) === id, 'item id');
      need(isStr(it.title, LIMITS.itemTitle), 'item title');
      need(STATUSES.includes(it.status), 'item status');
      need(Number.isInteger(it.score) && it.score >= 0 && it.score <= 10, 'item score');
      need(it.img === undefined || (isStr(it.img, LIMITS.url) && it.img.startsWith('https://')), 'item image');
    }
    const placed = new Set();
    const place = (id) => { need(Object.hasOwn(l.items, id) && !placed.has(id), 'item placement'); placed.add(id); };
    for (const t of l.tiers) {
      need(isObj(t) && ID.test(t.id) && isStr(t.name, LIMITS.tierName) && COLOR.test(t.color) && Array.isArray(t.items), 'tier');
      t.items.forEach(place);
    }
    l.pool.forEach(place);
    need(placed.size === items.length, 'item placement');
    need(l.seriesTiers === undefined || (isObj(l.seriesTiers) && Object.values(l.seriesTiers).every((ids) => Array.isArray(ids) && ids.length <= LIMITS.items)), 'series layout');
    need(l.same === undefined || (Array.isArray(l.same) && l.same.length <= LIMITS.same && sameIsValid(l)), 'same shows');
    need(l.activity === undefined || (Array.isArray(l.activity) && l.activity.length <= LIMITS.activity), 'activity');
  }
  for (const [k, max] of [['deleted', LIMITS.tombstones], ['templates', LIMITS.templates], ['watchlist', LIMITS.watchlist], ['dismissed', LIMITS.dismissed]]) {
    need(isObj(ws[k]) && Object.keys(ws[k]).length <= max, k);
  }
  need(ws.prefs === undefined || (isObj(ws.prefs) && Object.keys(ws.prefs).length <= LIMITS.prefs
    && Object.entries(ws.prefs).every(([k, e]) => isSyncedPref(k) && isObj(e) && isStr(e.v, LIMITS.prefValue) && Number.isFinite(e.t))
    && Object.values(ws.prefs).reduce((n, e) => n + e.v.length, 0) <= LIMITS.prefsBytes), 'preferences');
  for (const [id, t] of Object.entries(ws.templates)) {
    need(isObj(t) && ID.test(id) && t.id === id && isStr(t.name, LIMITS.tierName), 'template');
    need(Array.isArray(t.tiers) && t.tiers.length <= LIMITS.tiers && t.tiers.every((x) => isObj(x) && isStr(x.name, LIMITS.tierName) && COLOR.test(x.color)), 'template tiers');
  }
  for (const [id, w] of Object.entries(ws.watchlist)) {
    need(isObj(w) && /^\d{1,8}$/.test(id) && w.id === id && isStr(w.title, LIMITS.itemTitle), 'watchlist entry');
    need(w.img === undefined || (isStr(w.img, LIMITS.url) && w.img.startsWith('https://')), 'watchlist image');
  }
  return ws;
}

// ---- merge, counts, export/import ----
export const countItems = (ws) => Object.values(ws?.lists ?? {}).reduce((n, l) => n + Object.keys(l.items).length, 0);
export const rankedCount = (list) => list.tiers.reduce((n, t) => n + t.items.length, 0);

/** A list nobody has touched: dropped during merges so fresh devices don't add empty duplicates. */
export const isPristine = (l) => l.title === DEFAULT_TITLE && !l.description && l.createdAt === l.updatedAt && !Object.keys(l.items).length;

export function mergeWorkspaces(a, b, now = Date.now()) {
  const deleted = { ...a.deleted };
  for (const [k, t] of Object.entries(b.deleted ?? {})) deleted[k] = Math.max(t, deleted[k] ?? 0);
  let lists = { ...a.lists };
  for (const [id, l] of Object.entries(b.lists)) if (!lists[id] || l.updatedAt > lists[id].updatedAt) lists[id] = l;
  lists = Object.fromEntries(Object.entries(lists).filter(([id, l]) => !(deleted[id] >= l.updatedAt)));
  if (Object.values(lists).some((l) => !isPristine(l))) {
    lists = Object.fromEntries(Object.entries(lists).filter(([, l]) => !isPristine(l)));
  }
  const union = (k, tombKey) => Object.fromEntries(Object.entries({ ...a[k], ...b[k] }).filter(([id, v]) => {
    const made = typeof v === 'number' ? v : (v?.at ?? 0);
    return !(deleted[tombKey(id)] >= made);
  }));
  return sanitizeWorkspace({
    lists, deleted: pruneTombstones(deleted, now),
    templates: union('templates', (id) => id),
    watchlist: union('watchlist', (id) => `w_${id}`),
    dismissed: union('dismissed', (id) => `d_${id}`),
    prefs: Object.fromEntries(Object.entries({ ...a.prefs, ...b.prefs }).map(([k]) => [k, [a.prefs?.[k], b.prefs?.[k]].filter(Boolean).sort((x, y) => y.t - x.t)[0]])),
  }, now);
}

export function exportJSON(ws, listId) {
  const base = { app: 'anime-tier-list', schemaVersion: 2, exportedAt: new Date().toISOString() };
  return JSON.stringify(listId ? { ...base, kind: 'tierlist', list: ws.lists[listId] } : { ...base, kind: 'workspace', workspace: ws });
}

/** Returns the lists found in an export file, each with a fresh id (imports never overwrite). */
export function parseImport(text) {
  if (text.length > LIMITS.importBytes) throw new SchemaError('file is larger than 8 MB');
  let data;
  try { data = JSON.parse(text); } catch { throw new SchemaError('file is not valid JSON'); }
  if (data?.app !== 'anime-tier-list' || data.schemaVersion !== 2) throw new SchemaError('not an export from this app');
  const source = data.kind === 'tierlist' ? [data.list] : data.kind === 'workspace' ? Object.values(data.workspace?.lists ?? {}) : [];
  if (!source.length || !source.every((l) => isObj(l) && isObj(l.items) && Array.isArray(l.tiers))) throw new SchemaError('file contains no valid list');
  return source.slice(0, LIMITS.lists).map((l) => ({ ...sanitizeList(l), id: newId() }));
}
