// Data model shared by the browser and the Netlify Functions. Pure JS, no DOM, no dependencies.
//
// Workspace (what is saved locally and to the account):
//   { version: 2, lists: { [listId]: List }, deleted: { [listId]: deletedAtMs } }
// List:
//   { version: 2, id, title, description, visibility, createdAt, updatedAt,
//     settings: { titles, scores }, items: { [malId]: Item }, pool: [ids], tiers: [{ id, name, color, items: [ids] }] }
// Item: { id, title, status, score, img? }

export const SCHEMA_VERSION = 2;
export const APP_ID = "anime-tier-list";
export const MAIN_LIST_ID = "main";
export const DEFAULT_TITLE = "My Anime Rankings";
export const TOMBSTONE_TTL = 90 * 864e5;

export const LIMITS = {
  lists: 50,
  items: 5000,
  tiers: 30,
  title: 120,
  description: 500,
  itemTitle: 300,
  tierName: 40,
  img: 500,
  tombstones: 500,
  templates: 20,
  genres: 12,
  genreName: 30,
  workspaceBytes: 6 * 1024 * 1024,
  importBytes: 8 * 1024 * 1024,
};

export const COLORS = ["#ff7f7f", "#ffbf7f", "#ffdf7f", "#ffff7f", "#bfff7f", "#7fff7f", "#7fffff", "#7fbfff", "#bf7fff", "#ff7fbf", "#cfcfcf"];
export const DEFAULT_TIERS = [["S", "#ff7f7f"], ["A", "#ffbf7f"], ["B", "#ffdf7f"], ["C", "#ffff7f"], ["D", "#bfff7f"], ["F", "#7fbfff"]];
export const DEFAULT_SETTINGS = { titles: true, scores: false }; // compact and bg are stored only when set
/** Board background choices. A list stores "" (theme default), a preset key, or a #rrggbb colour. */
export const BACKGROUNDS = {
  midnight: "linear-gradient(160deg, #101330, #2a1c4d)",
  forest: "linear-gradient(160deg, #0d2b22, #1f4d3a)",
  dusk: "linear-gradient(160deg, #3b1c3f, #8a3d4f)",
  paper: "#f6f1e3",
};

export class SchemaError extends Error {
  constructor(message) { super(message); this.name = "SchemaError"; }
}

const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const validId = (v) => typeof v === "string" && ID_RE.test(v);
const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
const finite = (v, fallback) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : fallback);

let counter = 0;
export const newTierId = () => `t${Date.now().toString(36)}${(counter++).toString(36)}`;
export const newListId = () => {
  const rnd = globalThis.crypto?.randomUUID?.().replace(/-/g, "") ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  return `l${rnd}`.slice(0, 33);
};

export const defaultTiers = () => DEFAULT_TIERS.map(([name, color]) => ({ id: newTierId(), name, color, items: [] }));
export const freshBoard = () => ({ items: {}, pool: [], tiers: defaultTiers() });
export const pickBoard = (l) => ({ items: l.items, pool: l.pool, tiers: l.tiers });
export const itemCount = (l) => Object.keys(l.items).length;
export const rankedCount = (l) => l.tiers.reduce((n, t) => n + t.items.length, 0);

export function createList({ id = newListId(), title = DEFAULT_TITLE, description = "", now = Date.now(), createdAt = now, board = freshBoard() } = {}) {
  return {
    version: SCHEMA_VERSION, id, title, description, visibility: "private", createdAt, updatedAt: now,
    settings: { ...DEFAULT_SETTINGS }, items: board.items, pool: board.pool, tiers: board.tiers,
  };
}

/** The list every new install starts with. Fixed id + zero timestamps so it never beats real data in a merge. */
export const createWorkspace = () => ({
  version: SCHEMA_VERSION,
  lists: { [MAIN_LIST_ID]: createList({ id: MAIN_LIST_ID, now: 0, createdAt: 0 }) },
  deleted: {},
});

export const sortedListIds = (ws) =>
  Object.values(ws.lists).sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1)).map((l) => l.id);

/* ---------------- validation / sanitising ---------------- */

function sanitizeItem(key, raw) {
  if (!validId(key) || !isObj(raw)) return null;
  const score = Number.isFinite(+raw.score) ? Math.min(10, Math.max(0, Math.round(+raw.score))) : 0;
  const item = { id: key, title: str(raw.title, LIMITS.itemTitle).trim() || `#${key}`, status: str(raw.status, 20), score };
  if (typeof raw.img === "string" && raw.img.length <= LIMITS.img && /^https:\/\//i.test(raw.img)) item.img = raw.img;
  // optional metadata: only stored when known, so "missing" stays distinguishable from zero
  if (Array.isArray(raw.genres)) {
    const g = [...new Set(raw.genres.map((x) => str(x, LIMITS.genreName).trim()).filter(Boolean))].slice(0, LIMITS.genres);
    if (g.length) item.genres = g;
  }
  if (Number.isInteger(raw.year) && raw.year >= 1900 && raw.year <= 2100) item.year = raw.year;
  for (const k of ["members", "alPopularity", "addedAt", "rankedAt"]) {
    if (Number.isFinite(raw[k]) && raw[k] > 0) item[k] = Math.round(raw[k]);
  }
  return item;
}

/** Validates and repairs { items, pool, tiers }. Throws SchemaError when it is not a tier list at all. */
export function sanitizeBoard(raw) {
  if (!isObj(raw)) throw new SchemaError("This isn't a tier list (expected an object).");
  if (!isObj(raw.items)) throw new SchemaError('The tier list is missing its "items".');
  if (!Array.isArray(raw.tiers)) throw new SchemaError('The tier list is missing its "tiers".');
  if (!Array.isArray(raw.pool)) throw new SchemaError('The tier list is missing its "pool".');
  const keys = Object.keys(raw.items);
  if (keys.length > LIMITS.items) throw new SchemaError(`Too many anime in one list (the limit is ${LIMITS.items}).`);
  if (raw.tiers.length > LIMITS.tiers) throw new SchemaError(`Too many tiers (the limit is ${LIMITS.tiers}).`);

  const warnings = [];
  const items = {};
  let dropped = 0;
  for (const k of keys) {
    const it = sanitizeItem(k, raw.items[k]);
    if (it) items[k] = it; else dropped++;
  }
  if (dropped) warnings.push(`Skipped ${dropped} invalid anime entr${dropped === 1 ? "y" : "ies"}.`);

  const seen = new Set();
  let removed = 0;
  const take = (arr) => {
    const out = [];
    for (const id of Array.isArray(arr) ? arr : []) {
      if (typeof id === "string" && items[id] && !seen.has(id)) { seen.add(id); out.push(id); } else removed++;
    }
    return out;
  };
  const tierIds = new Set();
  const tiers = [];
  raw.tiers.forEach((t, i) => {
    if (!isObj(t)) return;
    const id = validId(t.id) && !tierIds.has(t.id) ? t.id : newTierId();
    tierIds.add(id);
    tiers.push({
      id,
      name: str(t.name, LIMITS.tierName).trim() || "?",
      color: typeof t.color === "string" && COLOR_RE.test(t.color) ? t.color : COLORS[i % COLORS.length],
      items: take(t.items),
      ...(t.locked === true ? { locked: true } : {}),
    });
  });
  const pool = take(raw.pool);
  const orphans = Object.keys(items).filter((id) => !seen.has(id));
  if (orphans.length) warnings.push(`${orphans.length} anime weren't placed anywhere and were moved to Unranked.`);
  if (removed) warnings.push(`Removed ${removed} duplicate or unknown placement${removed === 1 ? "" : "s"}.`);
  return { board: { items, pool: [...pool, ...orphans], tiers }, warnings };
}

export const isBackground = (v) => v === "" || Object.hasOwn(BACKGROUNDS, v) || (typeof v === "string" && COLOR_RE.test(v));

const sanitizeSettings = (s) => ({
  titles: s?.titles !== false,
  scores: s?.scores === true,
  ...(s?.compact === true ? { compact: true } : {}),
  ...(s?.bg && isBackground(s.bg) ? { bg: s.bg } : {}),
});

/* ---------------- tier templates (names + colours, no anime) ---------------- */

export function sanitizeTemplate(raw) {
  if (!isObj(raw) || !validId(raw.id) || !Array.isArray(raw.tiers)) return null;
  const tiers = raw.tiers.slice(0, LIMITS.tiers).filter(isObj).map((t, i) => ({
    name: str(t.name, LIMITS.tierName).trim() || "?",
    color: typeof t.color === "string" && COLOR_RE.test(t.color) ? t.color : COLORS[i % COLORS.length],
  }));
  if (!tiers.length) return null;
  return { id: raw.id, name: str(raw.name, LIMITS.title).trim() || "Untitled template", createdAt: finite(raw.createdAt, 0), tiers };
}

function sanitizeTemplates(raw) {
  const out = {};
  for (const r of Object.values(isObj(raw) || Array.isArray(raw) ? raw : {})) {
    const t = sanitizeTemplate(r);
    if (t && Object.keys(out).length < LIMITS.templates) out[t.id] = t;
  }
  return out;
}

/** Only adds the `templates` key when there is something in it. */
const withTemplates = (ws, templates) => (Object.keys(templates).length ? { ...ws, templates } : ws);

export function sanitizeList(raw, { now = Date.now() } = {}) {
  if (!isObj(raw)) throw new SchemaError("The tier list is not an object.");
  const { board, warnings } = sanitizeBoard(raw);
  const list = {
    version: SCHEMA_VERSION,
    id: validId(raw.id) ? raw.id : newListId(),
    title: str(raw.title, LIMITS.title).trim() || DEFAULT_TITLE,
    description: str(raw.description, LIMITS.description),
    visibility: "private", // publishing arrives with the sharing phase; imports and sync can never make a list public
    createdAt: finite(raw.createdAt, now),
    updatedAt: finite(raw.updatedAt, now),
    settings: sanitizeSettings(raw.settings),
    ...board,
  };
  return { list, warnings };
}

export function sanitizeWorkspace(raw, { strict = false, now = Date.now() } = {}) {
  if (!isObj(raw) || !(isObj(raw.lists) || Array.isArray(raw.lists))) throw new SchemaError("Not a tier-list workspace.");
  const entries = Array.isArray(raw.lists) ? raw.lists : Object.values(raw.lists);
  if (entries.length > LIMITS.lists) throw new SchemaError(`Too many tier lists (the limit is ${LIMITS.lists}).`);
  const lists = {};
  const warnings = [];
  for (const r of entries) {
    try {
      const { list, warnings: w } = sanitizeList(r, { now });
      if (lists[list.id]) list.id = newListId();
      lists[list.id] = list;
      warnings.push(...w.map((m) => `“${list.title}”: ${m}`));
    } catch (e) {
      if (!(e instanceof SchemaError)) throw e;
      if (strict) throw new SchemaError(`A tier list is invalid: ${e.message}`);
      warnings.push(`Skipped one list that couldn't be read (${e.message})`);
    }
  }
  const deleted = {};
  if (isObj(raw.deleted)) {
    for (const [id, t] of Object.entries(raw.deleted).slice(0, LIMITS.tombstones)) if (validId(id) && finite(t, 0)) deleted[id] = t;
  }
  return { ws: withTemplates({ version: SCHEMA_VERSION, lists, deleted }, sanitizeTemplates(raw.templates)), warnings };
}

const isLegacyBoard = (raw) => isObj(raw) && isObj(raw.items) && Array.isArray(raw.pool) && Array.isArray(raw.tiers);

/** Turn a pre-v2 single tier list ({items,pool,tiers}) into the "main" list of a workspace. */
export function migrateLegacyBoard(raw, { updatedAt = 0 } = {}) {
  const { board, warnings } = sanitizeBoard(raw);
  const list = createList({ id: MAIN_LIST_ID, now: updatedAt, createdAt: 0, board });
  return { ws: { version: SCHEMA_VERSION, lists: { [MAIN_LIST_ID]: list }, deleted: {} }, warnings };
}

/** Accepts either a v2 workspace or a legacy single list and returns a clean workspace. */
export function migrateAny(raw, opts = {}) {
  if (isObj(raw) && raw.version === SCHEMA_VERSION && raw.lists) return sanitizeWorkspace(raw, opts);
  if (isLegacyBoard(raw)) return migrateLegacyBoard(raw, opts);
  throw new SchemaError("Unrecognised data format.");
}

/* ---------------- merging (sync between devices) ---------------- */

/** Same shows in the same places (ignores titles, covers and other metadata). */
const placements = (l) => JSON.stringify([l.tiers.map((t) => [t.name, t.items]), [...l.pool].sort()]);

/**
 * Combine two workspaces list by list: the most recently edited copy of each list wins; on a tie `remote` wins.
 * Deletions are remembered as tombstones so a deleted list can't come back from a stale device.
 * Un-synced data from before v2 (updatedAt 0) that would lose to a different remote copy is kept as a separate list.
 *
 * `firstSync` is for the first time a browser meets an account. Timestamps can't be trusted then (ticking a checkbox
 * on an empty browser is "newer" than a year of rankings), so the account always wins: empty local lists are
 * ignored and local rankings that differ are kept as separate "(from this browser)" lists.
 */
export function mergeWorkspaces(local, remote, { now = Date.now(), firstSync = false } = {}) {
  const deleted = {};
  for (const src of [local.deleted, remote.deleted]) {
    for (const [id, t] of Object.entries(src || {})) if (now - t < TOMBSTONE_TTL) deleted[id] = Math.max(deleted[id] || 0, t);
  }
  const lists = {};
  const copies = [];
  const keepCopy = (l) => copies.push({ ...l, id: newListId(), title: `${l.title} (from this browser)`.slice(0, LIMITS.title), createdAt: now, updatedAt: now });
  const remoteHasLists = Object.keys(remote.lists).length > 0;
  for (const id of new Set([...Object.keys(local.lists), ...Object.keys(remote.lists)])) {
    const a = local.lists[id];
    const b = remote.lists[id];
    let win;
    if (firstSync) {
      const gone = (l) => deleted[id] && deleted[id] >= l.updatedAt;
      if (b && !gone(b)) {
        win = a && itemCount(a) > 0 && itemCount(b) === 0 ? a : b;
        if (win === b && a && itemCount(a) > 0 && placements(a) !== placements(b)) keepCopy(a);
      } else if (a && !(remoteHasLists && itemCount(a) === 0)) {
        if (deleted[id]) { if (itemCount(a) > 0) keepCopy(a); } else win = a;
      }
      if (win) lists[id] = win;
      continue;
    }
    win = a && b ? (a.updatedAt > b.updatedAt ? a : b) : a || b;
    if (a && b && win === b && a.updatedAt === 0 && itemCount(a) > 0 && placements(a) !== placements(b)) keepCopy(a);
    if (deleted[id] && deleted[id] >= win.updatedAt) continue;
    lists[id] = win;
  }
  for (const c of copies) if (Object.keys(lists).length < LIMITS.lists) lists[c.id] = c;

  const templates = {};
  for (const [id, t] of Object.entries({ ...local.templates, ...remote.templates })) {
    if (!deleted[id] && Object.keys(templates).length < LIMITS.templates) templates[id] = t;
  }
  return withTemplates({ version: SCHEMA_VERSION, lists, deleted }, templates);
}

/** Cheap change detector: every edit bumps its list's updatedAt, so this avoids stringifying the whole workspace. */
export const workspaceSignature = (ws) =>
  Object.values(ws.lists).map((l) => `${l.id}:${l.updatedAt}`).sort().join("|") + "#" +
  Object.entries(ws.deleted).map(([k, v]) => `${k}:${v}`).sort().join(",") + "#" +
  Object.keys(ws.templates || {}).sort().join(",");

/* ---------------- export / import files ---------------- */

const exportable = (l) => ({
  id: l.id, title: l.title, description: l.description, visibility: l.visibility, createdAt: l.createdAt, updatedAt: l.updatedAt,
  settings: l.settings, items: l.items, pool: l.pool, tiers: l.tiers,
});

export const exportList = (list, now = Date.now()) => ({
  app: APP_ID, schemaVersion: SCHEMA_VERSION, kind: "tierlist", exportedAt: new Date(now).toISOString(), list: exportable(list),
});

export const exportWorkspace = (ws, now = Date.now()) => ({
  app: APP_ID, schemaVersion: SCHEMA_VERSION, kind: "workspace", exportedAt: new Date(now).toISOString(),
  lists: sortedListIds(ws).map((id) => exportable(ws.lists[id])),
  ...(ws.templates ? { templates: Object.values(ws.templates) } : {}),
});

/** Parse an exported file. Returns { lists: [List], warnings } or throws SchemaError with a message fit for the UI. */
export function parseImport(text, { now = Date.now() } = {}) {
  if (typeof text !== "string" || !text.trim()) throw new SchemaError("The file is empty.");
  if (text.length > LIMITS.importBytes) throw new SchemaError("The file is too large to import.");
  let raw;
  try { raw = JSON.parse(text); } catch { throw new SchemaError("That file isn't valid JSON."); }
  if (!isObj(raw)) throw new SchemaError("That file doesn't contain a tier list.");
  if (raw.app !== undefined && raw.app !== APP_ID) throw new SchemaError("That file wasn't exported from Anime Tier List.");
  if (raw.schemaVersion !== undefined && !(Number.isInteger(raw.schemaVersion) && raw.schemaVersion >= 1)) throw new SchemaError("The file's schema version is invalid.");
  if (raw.schemaVersion > SCHEMA_VERSION) throw new SchemaError(`This file uses a newer format (version ${raw.schemaVersion}). Update the app and try again.`);

  if (raw.kind === "workspace" || (raw.lists !== undefined && raw.kind === undefined)) {
    const { ws, warnings } = sanitizeWorkspace(raw, { now });
    const lists = sortedListIds(ws).map((id) => ws.lists[id]);
    if (!lists.length) throw new SchemaError("The file doesn't contain any readable tier lists.");
    return { lists, warnings, templates: Object.values(ws.templates || {}) };
  }
  if (raw.kind === "tierlist" || isObj(raw.list)) {
    const { list, warnings } = sanitizeList(raw.list, { now });
    return { lists: [list], warnings };
  }
  if (isLegacyBoard(raw)) { // a bare { items, pool, tiers }
    const { board, warnings } = sanitizeBoard(raw);
    return { lists: [createList({ title: "Imported tier list", now, board })], warnings };
  }
  throw new SchemaError("That file doesn't look like an Anime Tier List export.");
}
