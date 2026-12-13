import { describe, expect, it } from "vitest";
import { computeStats } from "../src/lib/stats.js";
import { NO_FILTERS, filterItems, pickRandom, popularityKey, recent } from "../src/lib/filters.js";
import { cardKey } from "../src/lib/keyboard.js";
import { initStore, storeReducer } from "../src/lib/store.js";
import { tierReducer } from "../src/lib/tierState.js";
import { createList, createWorkspace, exportWorkspace, mergeWorkspaces, parseImport, sanitizeWorkspace } from "../shared/schema.js";
import { board } from "./helpers.js";

function sample() {
  const b = board([1, 2, 3, 4]); // scores 10, 9, 8, 7
  Object.assign(b.items[1], { genres: ["Action", "Drama"], year: 2001, members: 5 });
  Object.assign(b.items[2], { genres: ["Drama"], year: 2010, members: 50, status: "Watching" });
  Object.assign(b.items[4], { score: 0, title: "Zeta" });
  b.tiers[0].items = ["1", "2"];
  b.tiers[1].items = ["4"];
  b.pool = ["3"];
  return createList({ id: "main", now: 1, board: b });
}
const ids = (rows) => rows.map((r) => r.item.id);
const find = (list, filters) => ids(filterItems(list, { ...NO_FILTERS, ...filters }));

describe("statistics", () => {
  const s = computeStats(sample());
  it("counts, percentages and averages, leaving unscored shows out", () => {
    expect([s.total, s.ranked, s.unranked, s.scoredCount]).toEqual([4, 3, 1, 3]);
    expect(s.averageScore).toBe(9);
    expect(s.tiers.map((t) => t.count)).toEqual([2, 1, 0]);
    expect(s.tiers[0].percent).toBeCloseTo(66.667, 2);
    expect(s.tiers.map((t) => t.averageScore)).toEqual([9.5, null, null]);
    expect([s.highest.score, s.lowest.score]).toEqual([10, 8]);
  });
  it("reports how much metadata is known", () => {
    expect(s.genres[0]).toEqual({ label: "Drama", count: 2 });
    expect(s.genreKnown).toBe(2);
    expect(s.years.map((y) => y.label)).toEqual([2001, 2010]);
    expect(s.statuses).toEqual([{ label: "Completed", count: 3 }, { label: "Watching", count: 1 }]);
  });
  it("copes with an empty list", () => {
    const e = computeStats(createList());
    expect([e.total, e.averageScore, e.highest.score, e.tiers[0].percent]).toEqual([0, null, null, 0]);
  });
});

describe("filters and sorting", () => {
  it("filters on every field without touching the list", () => {
    const l = sample();
    const before = JSON.stringify(l);
    expect(find(l, { q: "zet" })).toEqual(["4"]);
    expect(find(l, { score: "9" })).toEqual(["1", "2"]);
    expect(find(l, { score: "none" })).toEqual(["4"]);
    expect(find(l, { status: "Watching" })).toEqual(["2"]);
    expect(find(l, { genre: "Drama", year: "2001" })).toEqual(["1"]);
    expect(find(l, { ranked: "unranked" })).toEqual(["3"]);
    expect(find(l, { sort: "score" })).toEqual(["1", "2", "3", "4"]);
    expect(find(l, { sort: "popularity" })).toEqual(["2", "1", "3", "4"]);
    expect(JSON.stringify(l)).toBe(before);
  });
  it("never mixes popularity scales", () => {
    const l = sample();
    l.items[3].alPopularity = 999999;
    expect(popularityKey(l)).toBe("members");
    expect(popularityKey(createList())).toBeNull();
  });
  it("picks randomly without repeating, and lists recent activity", () => {
    const l = sample();
    expect(pickRandom(l, "unranked")).toBe("3");
    expect(pickRandom(l, "all", "1", () => 0)).toBe("2");
    expect(pickRandom(createList(), "all")).toBeNull();
    l.items[1].rankedAt = 5; l.items[2].rankedAt = 9; l.items[3].rankedAt = 99;
    expect(recent(l, "rankedAt").map((i) => i.id)).toEqual(["2", "1"]);
  });
});

describe("bulk actions, locking and templates", () => {
  const start = () => { const { items, pool, tiers } = sample(); return { items, pool, tiers }; };
  const locked = () => tierReducer(start(), { type: "toggleLock", id: "t-S" });

  it("moves and removes several at once", () => {
    const moved = tierReducer(start(), { type: "moveMany", ids: ["3", "1"], to: "t-B", at: 7 });
    expect(moved.tiers[2].items).toEqual(["3", "1"]);
    expect(moved.pool).toEqual([]);
    expect(moved.items["3"].rankedAt).toBe(7);
    const gone = tierReducer(start(), { type: "remove", ids: ["1", "3"] });
    expect(Object.keys(gone.items)).toEqual(["2", "4"]);
    expect(gone.pool).toEqual([]);
  });

  it("a locked tier survives every way of changing it", () => {
    const s = locked();
    const actions = [
      { type: "move", id: "1", to: "pool" }, { type: "move", id: "3", to: "t-S" }, { type: "moveMany", ids: ["1", "2"], to: "t-B" },
      { type: "moveMany", ids: ["3"], to: "t-S" }, { type: "remove", ids: ["1"] }, { type: "renameTier", id: "t-S", name: "x" },
      { type: "recolorTier", id: "t-S" }, { type: "moveTier", id: "t-A", dir: -1 }, { type: "deleteTier", id: "t-S" },
      { type: "applyTemplate", tiers: [{ name: "Z", color: "#000000" }] },
    ];
    for (const a of actions) expect(tierReducer(s, a).tiers[0]).toEqual(s.tiers[0]);
    for (const type of ["unrankAll", "autoScore", "clear"]) {
      const out = tierReducer(s, { type });
      expect(out.tiers[0].items).toEqual(["1", "2"]);
      expect(out.items["1"]).toBeDefined();
    }
  });

  it("applies a template, keeping shows in tiers with the same name", () => {
    const out = tierReducer(start(), { type: "applyTemplate", tiers: [{ name: "s", color: "#000000" }, { name: "New", color: "#ffffff" }] });
    expect(out.tiers[0].items).toEqual(["1", "2"]);
    expect([...out.pool].sort()).toEqual(["3", "4"]);
  });

  it("saves, syncs, exports and deletes templates", () => {
    let s = storeReducer(initStore(createWorkspace()), { type: "saveTemplate", id: "tp1", name: "Mine", now: 100 });
    expect(s.ws.templates.tp1.tiers).toHaveLength(6);
    expect(sanitizeWorkspace(s.ws).ws.templates.tp1.name).toBe("Mine");
    expect(parseImport(JSON.stringify(exportWorkspace(s.ws))).templates).toHaveLength(1);
    const other = s.ws;
    s = storeReducer(s, { type: "deleteTemplate", id: "tp1", now: Date.now() });
    expect(mergeWorkspaces(other, s.ws).templates).toBeUndefined(); // the deletion wins over a stale device
  });

  it("keeps lock, compact and background through validation, and undo restores removals", () => {
    let s = initStore(createWorkspace());
    const run = (a) => { s = storeReducer(s, a); };
    run({ type: "board", action: { type: "import", list: [{ id: "1", title: "A", status: "Completed", score: 1, genres: ["Drama"], year: 2000 }] } });
    run({ type: "board", action: { type: "toggleLock", id: s.ws.lists.main.tiers[0].id } });
    run({ type: "settings", patch: { compact: true, bg: "#112233" } });
    run({ type: "settings", patch: { bg: "url(https://evil.test)" } });
    const l = sanitizeWorkspace(s.ws).ws.lists.main;
    expect(l.tiers[0].locked).toBe(true);
    expect(l.settings).toMatchObject({ compact: true, bg: "#112233" });
    expect(l.items["1"]).toMatchObject({ genres: ["Drama"], year: 2000 });
    run({ type: "board", action: { type: "remove", ids: ["1"] } });
    run({ type: "undo" });
    expect(s.ws.lists.main.items["1"]).toBeDefined();
  });
});

describe("keyboard", () => {
  const zones = [{ id: "s", ids: ["1", "2", "3"] }, { id: "a", ids: [], locked: true }, { id: "b", ids: ["4"] }, { id: "pool", ids: ["5", "6"] }];
  const k = (id, key, shift = false) => cardKey(zones, id, key, shift);
  it("moves focus and shows", () => {
    expect(k("1", "ArrowRight")).toEqual({ focus: "2" });
    expect(k("2", "ArrowDown")).toEqual({ focus: "4" });
    expect(k("3", "ArrowLeft", true)).toEqual({ move: { id: "3", to: "s", before: "2" } });
    expect(k("1", "ArrowRight", true)).toEqual({ move: { id: "1", to: "s", before: "3" } });
    expect(k("1", "ArrowDown", true)).toEqual({ move: { id: "1", to: "b", before: null } }); // skips the locked tier
    expect(k("5", "1")).toEqual({ move: { id: "5", to: "s", before: null } });
    expect(k("1", "0")).toEqual({ move: { id: "1", to: "pool", before: null } });
    expect(k("5", "2")).toBeNull();
    expect(k("5", "0")).toBeNull();
    expect(k("1", "ArrowUp")).toBeNull();
  });
});
