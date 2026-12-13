import { describe, expect, it } from "vitest";
import { activeList, historyInfo, initStore, storeReducer } from "../src/lib/store.js";
import { LOCAL_KEEP, MANUAL_KEEP, addManualSnapshot, planSnapshot } from "../src/lib/snapshots.js";
import { createList, migrateAny, parseImport, exportWorkspace, SchemaError } from "../shared/schema.js";
import { board } from "./helpers.js";

let clock = 10_000;
const run = (s, ...a) => a.reduce((x, act) => storeReducer(x, { now: (clock += 10), ...act }), s);
const start = (ids = [1, 2, 3]) => initStore({ version: 2, lists: { main: createList({ id: "main", now: 1000, createdAt: 0, board: board(ids) }) }, deleted: {} });
const ws = (ids) => ({ version: 2, lists: { main: createList({ id: "main", now: 1000, createdAt: 0, board: board(ids) }) }, deleted: {} });

describe("MyAnimeList changes and undo", () => {
  it("a status/score change is not an undo step and is kept by undo/redo", () => {
    let s = run(start(), { type: "board", action: { type: "move", id: "1", to: "t-S" } });
    s = run(s, { type: "board", action: { type: "setMal", id: "2", status: "Plan to Watch", score: 7 } });
    expect(s.hist.main.past).toHaveLength(1);
    s = run(s, { type: "undo" });
    expect(activeList(s).items["2"]).toMatchObject({ status: "Plan to Watch", score: 7 });
    expect(activeList(s).pool).toContain("1"); // the move itself was undone
    s = run(s, { type: "redo" });
    expect(activeList(s).items["2"].status).toBe("Plan to Watch");
  });

  it("setMal on an unknown show changes nothing", () => {
    const s = start();
    expect(run(s, { type: "board", action: { type: "setMal", id: "999", status: "Dropped" } }).ws).toBe(s.ws);
  });
});

describe("manual backups", () => {
  it("keeps manual and automatic backups separately within their limits", () => {
    let snaps = [];
    for (let i = 0; i < MANUAL_KEEP + 3; i++) snaps = addManualSnapshot(snaps, ws([1, 2, i + 10]), 1000 + i);
    expect(snaps.filter((x) => x.manual)).toHaveLength(MANUAL_KEEP);
    for (let i = 0; i < LOCAL_KEEP + 3; i++) snaps = planSnapshot(snaps, ws([1, 2, 50 + i]), ws([1]), 10_000_000 + i * 1_000_000);
    expect(snaps.filter((x) => !x.manual)).toHaveLength(LOCAL_KEEP);
    expect(snaps.filter((x) => x.manual)).toHaveLength(MANUAL_KEEP);
  });

  it("backing up identical content twice keeps a single copy", () => {
    let snaps = addManualSnapshot([], ws([1, 2]), 1);
    snaps = addManualSnapshot(snaps, ws([1, 2]), 2);
    expect(snaps).toHaveLength(1);
    expect(snaps[0].at).toBe(2);
  });

  it("a manual backup does not delay the next automatic one", () => {
    const snaps = addManualSnapshot([], ws([1, 2]), 5_000_000);
    expect(planSnapshot(snaps, ws([1, 2, 3]), ws([1, 2, 3, 4]), 5_000_100).filter((x) => !x.manual)).toHaveLength(1);
  });
});

describe("independence, migration and import safety", () => {
  it("edits, duplicates and deletes never leak between lists", () => {
    let s = run(start([1, 2]), { type: "duplicateList", id: "main", newId: "copy" });
    s = run(s, { type: "board", action: { type: "move", id: "1", to: "t-S" } }); // on the copy
    expect(s.ws.lists.main.pool).toEqual(["1", "2"]);
    s = run(s, { type: "deleteList", id: "copy" });
    expect(activeList(s).id).toBe("main");
    expect(activeList(s).pool).toEqual(["1", "2"]);
    expect(historyInfo(s).canUndo).toBe(false);
  });

  it("migrates an old single-list save without dropping anything", () => {
    const old = { items: { 5: { id: "5", title: "A", status: "Watching", score: 9, img: "https://x.test/a.jpg" } }, pool: [], tiers: [{ id: "t1", name: "Best", color: "#112233", items: ["5"] }] };
    const { ws: w } = migrateAny(old);
    const l = Object.values(w.lists)[0];
    expect(l.items["5"]).toMatchObject({ title: "A", status: "Watching", score: 9, img: "https://x.test/a.jpg" });
    expect(l.tiers[0]).toMatchObject({ name: "Best", color: "#112233", items: ["5"] });
  });

  it("rejects malformed files without touching anything, and importing never reuses existing ids", () => {
    expect(() => parseImport("{not json")).toThrow(SchemaError);
    expect(() => parseImport(JSON.stringify({ hello: 1 }))).toThrow(SchemaError);
    const file = exportWorkspace(ws([1, 2]));
    let s = run(start([1, 2]), { type: "importLists", lists: Object.values(parseImport(JSON.stringify(file)).lists) });
    expect(Object.keys(s.ws.lists)).toHaveLength(2);
    expect(s.ws.lists.main.pool).toEqual(["1", "2"]);
  });
});
