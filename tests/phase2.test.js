import { describe, expect, it } from "vitest";
import { tierReducer, allPlaced } from "../src/lib/tierState.js";
import { NO_FILTERS, activeFilters, filterItems } from "../src/lib/filters.js";
import { createList, LIMITS } from "../shared/schema.js";
import { board, item } from "./helpers.js";

const mk = (ids) => { const b = board(ids); return b; };
const run = (s, ...a) => a.reduce((x, act) => tierReducer(x, act), s);
const total = (s) => new Set(allPlaced(s)).size;

describe("tier editor", () => {
  it("deleting a tier moves its shows to Unranked or to another tier, never dropping them", () => {
    const s0 = run(mk([1, 2, 3]), { type: "moveMany", ids: ["1", "2"], to: "t-S" });
    const toPool = run(s0, { type: "deleteTier", id: "t-S" });
    expect(toPool.pool).toEqual(expect.arrayContaining(["1", "2", "3"]));
    expect(total(toPool)).toBe(3);
    const toA = run(s0, { type: "deleteTier", id: "t-S", to: "t-A" });
    expect(toA.tiers.find((t) => t.id === "t-A").items).toEqual(["1", "2"]);
    expect(toA.tiers.some((t) => t.id === "t-S")).toBe(false);
    expect(total(toA)).toBe(3);
    const bad = run(s0, { type: "deleteTier", id: "t-S", to: "nope" });
    expect(bad.pool).toEqual(expect.arrayContaining(["1", "2"]));
  });

  it("will not move shows into a locked tier or delete a locked tier", () => {
    const s0 = run(mk([1]), { type: "moveMany", ids: ["1"], to: "t-S" }, { type: "toggleLock", id: "t-A" });
    expect(run(s0, { type: "deleteTier", id: "t-S", to: "t-A" }).tiers.find((t) => t.id === "t-A").items).toEqual([]);
    expect(run(s0, { type: "deleteTier", id: "t-A" })).toBe(s0);
  });

  it("duplicates a tier's look without its shows, next to the original", () => {
    const s0 = run(mk([1]), { type: "moveMany", ids: ["1"], to: "t-S" }, { type: "duplicateTier", id: "t-S" });
    expect(s0.tiers.map((t) => t.name)).toEqual(["S", "S copy", "A", "B"]);
    expect(s0.tiers[1]).toMatchObject({ color: s0.tiers[0].color, items: [] });
    expect(total(s0)).toBe(1);
    expect(s0.tiers[1].id).not.toBe(s0.tiers[0].id);
  });

  it("sets a valid colour, ignores invalid ones and locked tiers", () => {
    const s = mk([1]);
    expect(run(s, { type: "setTierColor", id: "t-S", color: "#123abc" }).tiers[0].color).toBe("#123abc");
    expect(run(s, { type: "setTierColor", id: "t-S", color: "red" })).toBe(s);
    const locked = run(s, { type: "toggleLock", id: "t-S" });
    expect(run(locked, { type: "setTierColor", id: "t-S", color: "#123abc" }).tiers[0].color).toBe(s.tiers[0].color);
  });

  it("template: 'append' keeps every ranking, 'replace' demotes only unmatched tiers", () => {
    const s0 = run(mk([1, 2, 3]), { type: "moveMany", ids: ["1"], to: "t-S" }, { type: "moveMany", ids: ["2"], to: "t-B" });
    const tpl = [{ name: "S", color: "#111111" }, { name: "Good", color: "#222222" }];
    const add = run(s0, { type: "applyTemplate", tiers: tpl, mode: "append" });
    expect(add.tiers.slice(0, 3)).toEqual(s0.tiers);
    expect(add.tiers.map((t) => t.name)).toEqual(["S", "A", "B", "S", "Good"]);
    const rep = run(s0, { type: "applyTemplate", tiers: tpl });
    expect(rep.tiers.find((t) => t.name === "S").items).toEqual(["1"]);
    expect(rep.pool).toContain("2");
    expect(total(rep)).toBe(3);
  });

  it("template append respects the tier limit; replace refuses while a tier is locked", () => {
    const many = { ...mk([1]), tiers: Array.from({ length: LIMITS.tiers }, (_, i) => ({ id: `x${i}`, name: `T${i}`, color: "#ffffff", items: [] })) };
    expect(run(many, { type: "applyTemplate", tiers: [{ name: "N", color: "#000000" }], mode: "append" })).toBe(many);
    const locked = run(mk([1]), { type: "toggleLock", id: "t-S" });
    expect(run(locked, { type: "applyTemplate", tiers: [{ name: "N", color: "#000000" }] })).toBe(locked);
  });
});

describe("search, filters and sorting", () => {
  const list = () => {
    const b = mk([]);
    const add = (id, extra) => { b.items[id] = item(id, extra.score ?? 0, extra); b.pool.push(String(id)); };
    add(1, { title: "Cowboy Bebop", score: 10, year: 1998, status: "Completed", addedAt: 5, altTitles: ["Kaubōi Bibappu"] });
    add(20, { title: "Naruto", score: 7, year: 2002, status: "Watching", addedAt: 9 });
    add(300, { title: "Bleach", score: 0, status: "Plan to Watch", addedAt: 1 });
    const l = createList({ now: 1, board: b });
    return tierReducer(l, { type: "move", id: "20", to: "t-A", at: 100 });
  };
  const titles = (r) => r.map((x) => x.item.title);

  it("finds by title, MAL id (with or without #) and alternative title", () => {
    const l = list();
    expect(titles(filterItems(l, { q: "bebop" }))).toEqual(["Cowboy Bebop"]);
    expect(titles(filterItems(l, { q: "#300" }))).toEqual(["Bleach"]);
    expect(titles(filterItems(l, { q: "20" }))).toEqual(["Naruto"]);
    expect(titles(filterItems(l, { q: "bibappu" }))).toEqual(["Cowboy Bebop"]);
  });

  it("combines filters and filters by tier", () => {
    const l = list();
    expect(titles(filterItems(l, { tier: "t-A" }))).toEqual(["Naruto"]);
    expect(titles(filterItems(l, { tier: "unranked" }))).toEqual(["Bleach", "Cowboy Bebop"]);
    expect(titles(filterItems(l, { tier: "unranked", score: "9" }))).toEqual(["Cowboy Bebop"]);
    expect(filterItems(l, { tier: "t-A", status: "Completed" })).toEqual([]);
  });

  it("sorts by year, recently added and recently ranked; unknown values go last", () => {
    const l = list();
    expect(titles(filterItems(l, { sort: "year" }))).toEqual(["Naruto", "Cowboy Bebop", "Bleach"]);
    expect(titles(filterItems(l, { sort: "added" }))).toEqual(["Naruto", "Cowboy Bebop", "Bleach"]);
    expect(titles(filterItems(l, { sort: "ranked" }))[0]).toBe("Naruto");
  });

  it("never changes the ranking and lists active filters one by one", () => {
    const l = list();
    const before = JSON.stringify(l);
    filterItems(l, { q: "a", tier: "t-A", sort: "score" });
    expect(JSON.stringify(l)).toBe(before);
    expect(activeFilters(l, { ...NO_FILTERS, q: "x", tier: "t-A", status: "Watching" }).map((a) => a.key)).toEqual(["q", "status", "tier"]);
  });
});

describe("large collections", () => {
  it("filters and bulk-moves 5000 shows quickly", () => {
    const ids = Array.from({ length: 5000 }, (_, i) => i + 1);
    const l = createList({ now: 1, board: mk(ids) });
    const t0 = performance.now();
    const found = filterItems(l, { q: "show 49", sort: "score" });
    const moved = tierReducer(l, { type: "moveMany", ids: ids.map(String), to: "t-S" });
    const ms = performance.now() - t0;
    expect(found.length).toBeGreaterThan(0);
    expect(moved.tiers[0].items).toHaveLength(5000);
    expect(moved.pool).toHaveLength(0);
    expect(ms).toBeLessThan(1500);
  });
});
