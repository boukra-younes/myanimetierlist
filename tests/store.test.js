import { describe, expect, it } from "vitest";
import { COALESCE_MS, HISTORY_LIMIT, activeList, historyInfo, initStore, listsInOrder, storeReducer } from "../src/lib/store.js";
import { tierReducer } from "../src/lib/tierState.js";
import { LIMITS, createWorkspace, createList, sortedListIds } from "../shared/schema.js";
import { board } from "./helpers.js";

const start = (ids = [1, 2, 3, 4]) => {
  const l = createList({ id: "main", now: 1000, createdAt: 0, board: board(ids) });
  return initStore({ version: 2, lists: { main: l }, deleted: {} });
};
let clock = 10_000;
const run = (state, ...actions) => actions.reduce((s, a) => storeReducer(s, { now: (clock += 10), ...a }), state);
const edit = (action) => ({ type: "board", action });
const L = (s) => activeList(s);
const tier = (s, name) => L(s).tiers.find((t) => t.name === name);

describe("board editing through the store", () => {
  it("applies board actions to the open list and bumps updatedAt", () => {
    const s0 = start();
    const s1 = run(s0, edit({ type: "move", id: "1", to: "t-S" }));
    expect(tier(s1, "S").items).toEqual(["1"]);
    expect(L(s1).pool).toEqual(["2", "3", "4"]);
    expect(L(s1).updatedAt).toBeGreaterThan(L(s0).updatedAt);
  });

  it("updatedAt strictly increases even when the clock does not", () => {
    let s = start();
    const t = 5_000_000;
    s = storeReducer(s, { type: "board", action: { type: "move", id: "1", to: "t-S" }, now: t });
    const a = L(s).updatedAt;
    s = storeReducer(s, { type: "board", action: { type: "move", id: "2", to: "t-S" }, now: t });
    expect(L(s).updatedAt).toBe(a + 1);
  });
});

describe("undo / redo", () => {
  it("undoes and redoes a move", () => {
    let s = run(start(), edit({ type: "move", id: "1", to: "t-S" }));
    expect(historyInfo(s)).toEqual({ canUndo: true, canRedo: false });
    s = run(s, { type: "undo" });
    expect(L(s).pool).toContain("1");
    expect(tier(s, "S").items).toEqual([]);
    expect(historyInfo(s)).toEqual({ canUndo: false, canRedo: true });
    s = run(s, { type: "redo" });
    expect(tier(s, "S").items).toEqual(["1"]);
  });

  it("covers add, delete, rename, recolor, reorder and bulk operations", () => {
    const ops = [
      edit({ type: "addTier" }),
      edit({ type: "renameTier", id: "t-S", name: "Super" }),
      edit({ type: "recolorTier", id: "t-A" }),
      edit({ type: "moveTier", id: "t-A", dir: 1 }),
      edit({ type: "move", id: "1", to: "t-S" }),
      edit({ type: "autoScore" }),
      edit({ type: "deleteTier", id: "t-B" }),
      edit({ type: "unrankAll" }),
      edit({ type: "clear" }),
    ];
    const s0 = start();
    let s = s0;
    const snapshots = [];
    for (const op of ops) {
      s = run(s, op);
      snapshots.push(JSON.stringify([L(s).items, L(s).pool, L(s).tiers]));
      clock += COALESCE_MS * 2;
    }
    // walk all the way back, checking each intermediate state
    for (let i = ops.length - 2; i >= -1; i--) {
      s = run(s, { type: "undo" });
      const now = JSON.stringify([L(s).items, L(s).pool, L(s).tiers]);
      const expected = i === -1 ? JSON.stringify([L(s0).items, L(s0).pool, L(s0).tiers]) : snapshots[i];
      expect(now).toBe(expected);
    }
    expect(historyInfo(s).canUndo).toBe(false);
    for (let i = 0; i < ops.length; i++) s = run(s, { type: "redo" });
    expect(JSON.stringify([L(s).items, L(s).pool, L(s).tiers])).toBe(snapshots[ops.length - 1]);
  });

  it("does not record actions that change nothing", () => {
    let s = start();
    s = run(s, edit({ type: "move", id: "4", to: "pool" }), edit({ type: "moveTier", id: "t-S", dir: -1 }), edit({ type: "deleteTier", id: "nope" }), edit({ type: "renameTier", id: "t-S", name: "S" }), edit({ type: "unrankAll" }), edit({ type: "import", list: [] }));
    expect(historyInfo(s).canUndo).toBe(false);
  });

  it("does not record re-importing identical data", () => {
    const list = [{ id: "1", title: "Show 1", status: "Completed", score: 10 }];
    let s = run(start([1]), edit({ type: "import", list: [{ id: "1", title: "Show 1", status: "Completed", score: 10 }] }));
    s = run(s, { type: "undo" });
    s = run(s, edit({ type: "import", list }));
    expect(historyInfo(s).canUndo).toBe(false);
  });

  it("a new edit clears the redo stack", () => {
    let s = run(start(), edit({ type: "move", id: "1", to: "t-S" }), { type: "undo" });
    expect(historyInfo(s).canRedo).toBe(true);
    s = run(s, edit({ type: "move", id: "2", to: "t-A" }));
    expect(historyInfo(s).canRedo).toBe(false);
  });

  it("undo/redo with nothing to do is a no-op", () => {
    const s = start();
    expect(storeReducer(s, { type: "undo" })).toBe(s);
    expect(storeReducer(s, { type: "redo" })).toBe(s);
  });

  it("caps history length", () => {
    let s = start(["a"]);
    for (let i = 0; i < HISTORY_LIMIT + 40; i++) s = run(s, edit({ type: "move", id: "a", to: i % 2 ? "t-S" : "t-A" }));
    expect(s.hist.main.past.length).toBe(HISTORY_LIMIT);
    let n = 0;
    while (historyInfo(s).canUndo) { s = run(s, { type: "undo" }); n++; }
    expect(n).toBe(HISTORY_LIMIT);
  });

  it("merges rapid renames of the same tier into one undo step", () => {
    let s = start();
    const t0 = 1_000_000;
    for (const [i, name] of ["N", "Ne", "New", "New!"].entries()) {
      s = storeReducer(s, { type: "board", action: { type: "renameTier", id: "t-S", name }, now: t0 + i * 100 });
    }
    expect(s.hist.main.past).toHaveLength(1);
    s = run(s, { type: "undo" });
    expect(tier(s, "S").name).toBe("S");
  });

  it("keeps separate steps for slow renames and for different tiers", () => {
    let s = start();
    s = storeReducer(s, { type: "board", action: { type: "renameTier", id: "t-S", name: "X" }, now: 1_000_000 });
    s = storeReducer(s, { type: "board", action: { type: "renameTier", id: "t-S", name: "XY" }, now: 1_000_000 + COALESCE_MS + 1 });
    s = storeReducer(s, { type: "board", action: { type: "renameTier", id: "t-A", name: "Z" }, now: 1_000_000 + COALESCE_MS + 2 });
    expect(s.hist.main.past).toHaveLength(3);
  });

  it("cover art loading is not an undo step and survives undo", () => {
    let s = run(start(), edit({ type: "move", id: "1", to: "t-S" }));
    s = run(s, edit({ type: "covers", covers: { 1: { img: "https://x.test/1.jpg" }, 2: { img: "https://x.test/2.jpg" } } }));
    expect(s.hist.main.past).toHaveLength(1);
    s = run(s, { type: "undo" });
    expect(L(s).items["1"].img).toBe("https://x.test/1.jpg");
    expect(L(s).items["2"].img).toBe("https://x.test/2.jpg");
  });

  it("history is kept per list when switching", () => {
    let s = run(start(), edit({ type: "move", id: "1", to: "t-S" }));
    s = run(s, { type: "createList", title: "Second" });
    expect(historyInfo(s).canUndo).toBe(false);
    s = run(s, { type: "switchList", id: "main" });
    expect(historyInfo(s).canUndo).toBe(true);
  });

  it("undoing the same as the pure reducer would have done", () => {
    const s0 = start();
    const s1 = run(s0, edit({ type: "autoScore" }));
    const pure = tierReducer({ items: L(s0).items, pool: L(s0).pool, tiers: L(s0).tiers }, { type: "autoScore" });
    expect(L(s1).tiers.map((t) => t.items)).toEqual(pure.tiers.map((t) => t.items));
  });
});

describe("managing lists", () => {
  it("creates a list with default tiers and makes it active", () => {
    let s = run(start(), { type: "createList", title: "  Movies  ", description: "d" });
    expect(listsInOrder(s)).toHaveLength(2);
    expect(L(s)).toMatchObject({ title: "Movies", description: "d", visibility: "private", pool: [], items: {} });
    expect(L(s).tiers.map((t) => t.name)).toEqual(["S", "A", "B", "C", "D", "F"]);
  });

  it("falls back to a default title", () => {
    expect(L(run(start(), { type: "createList", title: "   " })).title).toBe("My Anime Rankings");
  });

  it("lists are independent", () => {
    let s = run(start(), { type: "createList", title: "B" });
    const second = s.activeId;
    s = run(s, edit({ type: "addTier" }), edit({ type: "import", list: [{ id: "99", title: "N", status: "Completed", score: 1 }] }));
    expect(L(s).tiers).toHaveLength(7);
    s = run(s, { type: "switchList", id: "main" });
    expect(L(s).tiers).toHaveLength(3);
    expect(Object.keys(L(s).items)).toHaveLength(4);
    expect(s.ws.lists[second].pool).toEqual(["99"]);
  });

  it("duplicates a list without sharing state", () => {
    let s = run(start(), edit({ type: "move", id: "1", to: "t-S" }));
    s = run(s, { type: "settings", patch: { scores: true } });
    const orig = s.activeId;
    s = run(s, { type: "duplicateList", id: orig });
    expect(s.activeId).not.toBe(orig);
    expect(L(s).title).toBe("Show".length ? "My Anime Rankings (copy)" : "");
    expect(tier(s, "S").items).toEqual(["1"]);
    expect(L(s).settings.scores).toBe(true);
    s = run(s, edit({ type: "move", id: "1", to: "pool" }));
    expect(s.ws.lists[orig].tiers.find((t) => t.name === "S").items).toEqual(["1"]);
    expect(s.hist[s.activeId].past).toHaveLength(1); // the copy starts with a clean history
  });

  it("renames and edits the description, ignoring empty titles", () => {
    let s = run(start(), { type: "updateListMeta", id: "main", title: "Fall", description: " notes " });
    expect(L(s)).toMatchObject({ title: "Fall", description: "notes" });
    s = run(s, { type: "updateListMeta", id: "main", title: "   " });
    expect(L(s).title).toBe("Fall");
    const same = storeReducer(s, { type: "updateListMeta", id: "main", title: "Fall", description: "notes" });
    expect(same).toBe(s);
  });

  it("settings are per list", () => {
    let s = run(start(), { type: "settings", patch: { scores: true, titles: false } });
    const first = s.activeId;
    s = run(s, { type: "createList" });
    expect(L(s).settings).toEqual({ titles: true, scores: false });
    expect(s.ws.lists[first].settings).toEqual({ titles: false, scores: true });
  });

  it("deleting records a tombstone, drops history and moves to a neighbour", () => {
    let s = start();
    s = run(s, { type: "createList", title: "B" });
    const b = s.activeId;
    s = run(s, edit({ type: "addTier" }));
    s = run(s, { type: "deleteList", id: b });
    expect(s.ws.lists[b]).toBeUndefined();
    expect(s.ws.deleted[b]).toBeGreaterThan(0);
    expect(s.hist[b]).toBeUndefined();
    expect(s.activeId).toBe("main");
  });

  it("deleting a list that is not open keeps the open one", () => {
    let s = run(start(), { type: "createList", title: "B" });
    const b = s.activeId;
    s = run(s, { type: "deleteList", id: "main" });
    expect(s.activeId).toBe(b);
  });

  it("deleting the last list leaves a fresh default list", () => {
    let s = run(start(), { type: "deleteList", id: "main" });
    expect(listsInOrder(s)).toHaveLength(1);
    expect(s.activeId).not.toBe("main");
    expect(L(s).tiers).toHaveLength(6);
    expect(s.ws.deleted.main).toBeDefined();
  });

  it("enforces the list limit", () => {
    let s = start();
    for (let i = 0; i < LIMITS.lists + 5; i++) s = run(s, { type: "createList" });
    expect(listsInOrder(s)).toHaveLength(LIMITS.lists);
  });

  it("imports as NEW private lists and never touches existing ones", () => {
    const s0 = start();
    const incoming = { ...createList({ id: "main", now: 5, board: board([7, 8]) }), title: "Imported", visibility: "public" };
    const s1 = run(s0, { type: "importLists", lists: [incoming, { ...incoming, title: "Imported 2" }] });
    expect(listsInOrder(s1)).toHaveLength(3);
    expect(s1.ws.lists.main).toBe(s0.ws.lists.main); // untouched, even though the import carried id "main"
    expect(L(s1).title).toBe("Imported");
    expect(listsInOrder(s1).every((l) => l.visibility === "private")).toBe(true);
    expect(new Set(Object.keys(s1.ws.lists)).size).toBe(3);
  });

  it("switching to a missing list is ignored", () => {
    const s = start();
    expect(storeReducer(s, { type: "switchList", id: "nope" })).toBe(s);
  });
});

describe("replaceWorkspace (sync)", () => {
  it("keeps history only for lists that did not change", () => {
    let s = run(start(), edit({ type: "move", id: "1", to: "t-S" }));
    s = run(s, { type: "createList", title: "B" });
    s = run(s, edit({ type: "addTier" }));
    const remote = { ...s.ws, lists: { ...s.ws.lists, [s.activeId]: { ...L(s), updatedAt: L(s).updatedAt + 500, title: "Remote title" } } };
    const s2 = run(s, { type: "replaceWorkspace", ws: remote });
    expect(s2.hist.main).toBeDefined();
    expect(s2.hist[s.activeId]).toBeUndefined();
    expect(L(s2).title).toBe("Remote title");
  });

  it("falls back to another list if the open one was deleted elsewhere", () => {
    let s = run(start(), { type: "createList" });
    const open = s.activeId;
    const { [open]: _gone, ...rest } = s.ws.lists;
    s = run(s, { type: "replaceWorkspace", ws: { ...s.ws, lists: rest } });
    expect(s.activeId).toBe("main");
  });

  it("never ends up with zero lists", () => {
    const s = run(start(), { type: "replaceWorkspace", ws: { version: 2, lists: {}, deleted: {} } });
    expect(listsInOrder(s)).toHaveLength(1);
    expect(sortedListIds(s.ws)).toContain(s.activeId);
  });

  it("initStore starts on the preferred list when it exists", () => {
    const ws = createWorkspace();
    expect(initStore(ws, "main").activeId).toBe("main");
    expect(initStore(ws, "missing").activeId).toBe("main");
  });
});
