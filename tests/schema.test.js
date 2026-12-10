import { describe, expect, it } from "vitest";
import {
  LIMITS, SchemaError, createWorkspace, exportList, exportWorkspace, mergeWorkspaces, migrateAny, parseImport,
  sanitizeBoard, sanitizeWorkspace, workspaceSignature, MAIN_LIST_ID, createList,
} from "../shared/schema.js";
import { board, item, listWith } from "./helpers.js";

describe("sanitizeBoard", () => {
  it("accepts a valid board unchanged", () => {
    const b = board([1, 2, 3]);
    b.tiers[0].items = ["1"]; b.pool = ["2", "3"];
    const { board: out, warnings } = sanitizeBoard(b);
    expect(out.tiers[0].items).toEqual(["1"]);
    expect(out.pool).toEqual(["2", "3"]);
    expect(warnings).toEqual([]);
  });

  it("rejects things that are not tier lists", () => {
    for (const bad of [null, 5, "x", [], {}, { items: {}, pool: [] }, { items: [], pool: [], tiers: [] }, { items: {}, pool: {}, tiers: [] }]) {
      expect(() => sanitizeBoard(bad)).toThrow(SchemaError);
    }
  });

  it("repairs duplicates, unknown ids and unplaced anime", () => {
    const raw = { items: { 1: item(1), 2: item(2), 3: item(3) }, pool: ["1", "ghost", "3"], tiers: [{ id: "a", name: "S", color: "#ff0000", items: ["1", "2", "2", 7] }] };
    const { board: out, warnings } = sanitizeBoard(raw);
    expect(out.tiers[0].items).toEqual(["1", "2"]); // tier wins over pool, duplicate dropped
    expect(out.pool).toEqual(["3"]);
    expect(warnings.length).toBe(1);
    const all = [...out.pool, ...out.tiers.flatMap((t) => t.items)].sort();
    expect(all).toEqual(["1", "2", "3"]);
  });

  it("moves anime that were not placed anywhere into Unranked", () => {
    const { board: out, warnings } = sanitizeBoard({ items: { 1: item(1), 2: item(2) }, pool: [], tiers: [] });
    expect(out.pool.sort()).toEqual(["1", "2"]);
    expect(warnings[0]).toMatch(/Unranked/);
  });

  it("cleans tier fields and item fields", () => {
    const raw = {
      items: { 1: { id: "1", title: "  Hi  ", status: "Completed", score: 99, img: "javascript:alert(1)" }, 2: { title: "no img", score: "7.4", img: "https://x.test/a.jpg" }, "bad id!": item(9), 3: "nope" },
      pool: [], tiers: [{ id: "dup", name: "   ", color: "red", items: [] }, { id: "dup", name: "B", color: "#12345", items: [] }, null],
    };
    const { board: out } = sanitizeBoard(raw);
    expect(Object.keys(out.items).sort()).toEqual(["1", "2"]);
    expect(out.items["1"]).toEqual({ id: "1", title: "Hi", status: "Completed", score: 10 });
    expect(out.items["2"].score).toBe(7);
    expect(out.items["2"].img).toBe("https://x.test/a.jpg");
    expect(out.tiers).toHaveLength(2);
    expect(out.tiers[0].name).toBe("?");
    expect(out.tiers[0].color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(new Set(out.tiers.map((t) => t.id)).size).toBe(2);
  });

  it("enforces size limits", () => {
    const many = {}; for (let i = 0; i <= LIMITS.items; i++) many[i] = item(i);
    expect(() => sanitizeBoard({ items: many, pool: [], tiers: [] })).toThrow(/Too many anime/);
    expect(() => sanitizeBoard({ items: {}, pool: [], tiers: Array(LIMITS.tiers + 1).fill({}) })).toThrow(/Too many tiers/);
  });
});

describe("migrations", () => {
  it("turns a legacy single list into the main list of a workspace", () => {
    const legacy = { items: { 1: item(1) }, pool: ["1"], tiers: [{ id: "t1", name: "S", color: "#ff7f7f", items: [] }], savedAt: "2026-01-01" };
    const { ws } = migrateAny(legacy, { updatedAt: 555 });
    expect(Object.keys(ws.lists)).toEqual([MAIN_LIST_ID]);
    const l = ws.lists.main;
    expect(l.version).toBe(2);
    expect(l.updatedAt).toBe(555);
    expect(l.visibility).toBe("private");
    expect(l.tiers[0].id).toBe("t1");
    expect(l.settings).toEqual({ titles: true, scores: false });
  });

  it("is idempotent for v2 data", () => {
    const ws = createWorkspace();
    const again = migrateAny(JSON.parse(JSON.stringify(ws))).ws;
    expect(again.lists.main.tiers.map((t) => t.name)).toEqual(["S", "A", "B", "C", "D", "F"]);
    expect(workspaceSignature(again)).toBe(workspaceSignature(ws));
  });

  it("rejects unknown formats", () => {
    expect(() => migrateAny({ hello: 1 })).toThrow(SchemaError);
    expect(() => migrateAny(null)).toThrow(SchemaError);
  });

  it("never lets sync data make a list public", () => {
    const raw = { version: 2, lists: { a: { ...listWith([1]), id: "a", visibility: "public" } } };
    expect(sanitizeWorkspace(raw).ws.lists.a.visibility).toBe("private");
  });

  it("strict mode rejects a broken list, lenient mode skips it", () => {
    const raw = { version: 2, lists: { a: { ...listWith([1]), id: "a" }, b: { id: "b", items: 3 } } };
    expect(() => sanitizeWorkspace(raw, { strict: true })).toThrow(SchemaError);
    const { ws, warnings } = sanitizeWorkspace(raw);
    expect(Object.keys(ws.lists)).toEqual(["a"]);
    expect(warnings.length).toBe(1);
  });

  it("limits the number of lists", () => {
    const lists = {}; for (let i = 0; i <= LIMITS.lists; i++) lists[`l${i}`] = { ...listWith([]), id: `l${i}` };
    expect(() => sanitizeWorkspace({ version: 2, lists })).toThrow(/Too many tier lists/);
  });
});

describe("JSON export / import", () => {
  it("round-trips a list", () => {
    const l = { ...listWith([1, 2, 3]), title: "Winter 2026", description: "notes" };
    const { lists, warnings } = parseImport(JSON.stringify(exportList(l)));
    expect(warnings).toEqual([]);
    expect(lists).toHaveLength(1);
    expect(lists[0]).toMatchObject({ title: "Winter 2026", description: "notes", items: l.items, pool: l.pool, tiers: l.tiers });
  });

  it("includes a schema version and app id", () => {
    const e = exportList(listWith([1]));
    expect(e.schemaVersion).toBe(2);
    expect(e.app).toBe("anime-tier-list");
  });

  it("round-trips a whole workspace", () => {
    const ws = createWorkspace();
    ws.lists.x = { ...listWith([1]), id: "x", createdAt: 5 };
    const { lists } = parseImport(JSON.stringify(exportWorkspace(ws)));
    expect(lists).toHaveLength(2);
  });

  it("imports a bare legacy board", () => {
    const { lists } = parseImport(JSON.stringify(board([1, 2])));
    expect(lists[0].title).toBe("Imported tier list");
    expect(Object.keys(lists[0].items)).toHaveLength(2);
  });

  it.each([
    ["", /empty/],
    ["   ", /empty/],
    ["{not json", /valid JSON/],
    ["[]", /doesn't contain/],
    ["42", /doesn't contain/],
    ['{"app":"other-app","list":{}}', /wasn't exported/],
    ['{"app":"anime-tier-list","schemaVersion":99,"kind":"tierlist","list":{}}', /newer format/],
    ['{"app":"anime-tier-list","schemaVersion":"two","list":{}}', /schema version/],
    ['{"app":"anime-tier-list","schemaVersion":2,"kind":"tierlist","list":{"items":{}}}', /tiers/],
    ['{"foo":"bar"}', /doesn't look like/],
    ['{"kind":"workspace","lists":[]}', /any readable/],
  ])("rejects malformed file %j", (text, re) => {
    expect(() => parseImport(text)).toThrow(re);
  });

  it("rejects an oversized file", () => {
    expect(() => parseImport("x".repeat(LIMITS.importBytes + 1))).toThrow(/too large/);
  });

  it("reports repairs as warnings instead of failing", () => {
    const e = exportList(listWith([1, 2]));
    e.list.pool = ["1", "1", "zzz"];
    const { lists, warnings } = parseImport(JSON.stringify(e));
    expect(warnings.length).toBeGreaterThan(0);
    expect(lists[0].pool.sort()).toEqual(["1", "2"]);
  });
});

describe("mergeWorkspaces", () => {
  const ws = (...lists) => ({ version: 2, lists: Object.fromEntries(lists.map((l) => [l.id, l])), deleted: {} });
  const L = (id, updatedAt, ids = [1]) => ({ ...listWith(ids), id, updatedAt, createdAt: updatedAt, title: `${id}@${updatedAt}` });

  it("keeps the most recently edited copy of each list and unions the rest", () => {
    const m = mergeWorkspaces(ws(L("a", 10), L("b", 50)), ws(L("a", 20), L("c", 5)));
    expect(m.lists.a.updatedAt).toBe(20);
    expect(m.lists.b.updatedAt).toBe(50);
    expect(Object.keys(m.lists).sort()).toEqual(["a", "b", "c"]);
  });

  it("prefers remote on a tie", () => {
    const local = L("a", 10); const remote = { ...L("a", 10), title: "remote" };
    expect(mergeWorkspaces(ws(local), ws(remote)).lists.a.title).toBe("remote");
  });

  it("tombstones stop deleted lists coming back, but not lists edited afterwards", () => {
    const stale = ws(L("a", 10));
    const deleter = { version: 2, lists: {}, deleted: { a: 100 } };
    expect(mergeWorkspaces(stale, deleter, { now: 200 }).lists.a).toBeUndefined();
    expect(mergeWorkspaces(deleter, stale, { now: 200 }).lists.a).toBeUndefined();
    const edited = ws(L("a", 150));
    expect(mergeWorkspaces(edited, deleter, { now: 200 }).lists.a).toBeDefined();
  });

  it("drops old tombstones", () => {
    const m = mergeWorkspaces({ version: 2, lists: {}, deleted: { a: 1 } }, { version: 2, lists: {}, deleted: {} }, { now: 1e12 });
    expect(m.deleted).toEqual({});
  });

  it("keeps un-synced pre-v2 browser data as a copy when the account has a different version", () => {
    const local = { ...L("main", 0, [1, 2, 3]) };
    const remote = { ...L("main", 999, [7]) };
    const m = mergeWorkspaces(ws(local), ws(remote), { now: 2000 });
    const lists = Object.values(m.lists);
    expect(lists).toHaveLength(2);
    expect(m.lists.main.updatedAt).toBe(999);
    expect(lists.find((l) => l.id !== "main").title).toMatch(/from this browser/);
  });

  it("does not make a copy for an untouched default list", () => {
    const m = mergeWorkspaces(createWorkspace(), ws({ ...L("main", 999, [7]) }));
    expect(Object.keys(m.lists)).toEqual(["main"]);
  });

  it("signature changes when a list changes", () => {
    const a = ws(L("a", 10)); const b = ws(L("a", 11));
    expect(workspaceSignature(a)).not.toBe(workspaceSignature(b));
    expect(workspaceSignature(a)).toBe(workspaceSignature(ws(L("a", 10))));
  });

  it("createList produces the documented shape", () => {
    const l = createList({ now: 5 });
    expect(Object.keys(l).sort()).toEqual(["createdAt", "description", "id", "items", "pool", "settings", "tiers", "title", "updatedAt", "version", "visibility"]);
  });
});
