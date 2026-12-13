import { describe, expect, it, vi } from "vitest";
import { START, createTournament, distribute, finished, nextPair, pairKey, progress, ranking, ratings, record, skip, target, undoLast } from "../src/lib/tournament.js";
import { tierReducer } from "../src/lib/tierState.js";
import { appendActivity, ACTIVITY_LIMIT, diffActivity, sanitizeActivity } from "../shared/activity.js";
import { computeWrapped, dayRange, trackingStart, yearRange } from "../src/lib/wrapped.js";
import { browseVars, undoPlan, usable } from "../src/lib/swipe.js";
import { activeList, initStore, storeReducer } from "../src/lib/store.js";
import { createList, createWorkspace, exportList, parseImport, sanitizeList, sanitizeWorkspace } from "../shared/schema.js";
import { createCatalog } from "../src/lib/catalog.js";
import { createCache } from "../src/lib/cache.js";
import { board, item } from "./helpers.js";

const ids = (n) => Array.from({ length: n }, (_, i) => String(i + 1));

describe("tournament", () => {
  it("never repeats a pair or a skipped pair, and always ends", () => {
    let t = createTournament(ids(6));
    const seen = new Set();
    let steps = 0;
    for (let pair = nextPair(t); pair && steps < 100; pair = nextPair(t), steps++) {
      const k = pairKey(...pair);
      expect(seen.has(k)).toBe(false);
      seen.add(k);
      t = steps % 5 === 4 ? skip(t, ...pair) : record(t, pair[0], pair[1], steps % 3 === 0 ? "a" : steps % 3 === 1 ? "b" : "tie");
    }
    expect(nextPair(t)).toBeNull();
    expect(seen.size).toBe(15); // every pair of 6, each exactly once
  });

  it("Elo: winners rise, losers fall, equal results stay level, skips change nothing", () => {
    let t = record(createTournament(["1", "2", "3"]), "1", "2", "a");
    let { r } = ratings(t);
    expect(r.get("1")).toBeGreaterThan(START);
    expect(r.get("2")).toBeLessThan(START);
    expect(r.get("3")).toBe(START);
    expect(r.get("1") + r.get("2")).toBeCloseTo(2 * START); // points only move between the two
    const before = ratings(t).r.get("1");
    t = skip(t, "1", "3");
    expect(ratings(t).r.get("1")).toBe(before);
    const tie = ratings(record(createTournament(["1", "2"]), "1", "2", "tie")).r;
    expect(tie.get("1")).toBe(START);
    expect(tie.get("2")).toBe(START);
  });

  it("an upset moves ratings more than an expected win", () => {
    let t = createTournament(["1", "2"]);
    for (let i = 0; i < 3; i++) t = record(t, "1", "2", "a");
    const gap = ratings(t).r.get("1") - ratings(t).r.get("2");
    const expected = ratings(record(t, "1", "2", "a")).r.get("1") - ratings(t).r.get("1");
    const upset = ratings(record(t, "1", "2", "b")).r.get("2") - ratings(t).r.get("2");
    expect(gap).toBeGreaterThan(0);
    expect(upset).toBeGreaterThan(expected);
  });

  it("recovers a clear order from consistent choices", () => {
    let t = createTournament(ids(8));
    for (let pair = nextPair(t); pair && !finished(t); pair = nextPair(t)) {
      const [a, b] = pair;
      t = record(t, a, b, +a < +b ? "a" : "b"); // lower number always preferred
    }
    const order = ranking(t).map((r) => r.id);
    expect(order[0]).toBe("1");
    expect(order[order.length - 1]).toBe("8");
    expect(order.slice(0, 3).every((id) => +id <= 4)).toBe(true);
    expect(progress(t).done).toBe(target(8));
  });

  it("flags shows with too few comparisons and ranks them in the middle", () => {
    let t = createTournament(ids(4));
    t = record(t, "1", "2", "a");
    const r = ranking(t);
    expect(r.find((x) => x.id === "3").lowConfidence).toBe(true);
    expect(r.find((x) => x.id === "1").lowConfidence).toBe(true); // compared once
    expect(r.map((x) => x.id)[0]).toBe("1");
    expect(r.map((x) => x.id)[3]).toBe("2");
  });

  it("can undo, survives a JSON round trip (stop and resume) and ignores removed shows", () => {
    let t = record(record(createTournament(ids(4)), "1", "2", "a"), "3", "4", "b");
    t = undoLast(t);
    const resumed = JSON.parse(JSON.stringify(t));
    expect(resumed.results).toHaveLength(1);
    expect(nextPair(resumed)).not.toBeNull();
    expect(ranking({ ...resumed, ids: ["1", "3"] }).map((x) => x.id).sort()).toEqual(["1", "3"]); // "2" removed
  });

  it("stays fast on a large collection", () => {
    let t = createTournament(ids(200));
    const t0 = performance.now();
    for (let i = 0; i < 300; i++) { const p = nextPair(t); t = record(t, p[0], p[1], i % 2 ? "a" : "b"); }
    expect(ranking(t)).toHaveLength(200);
    expect(performance.now() - t0).toBeLessThan(4000);
    expect(target(200)).toBeLessThan(200 * 199 / 2);
  });

  it("splits a ranking across tiers evenly or pyramid-shaped without losing anyone", () => {
    const order = ids(10);
    const even = distribute(order, 3, "even");
    expect(even.map((g) => g.length)).toEqual([3, 4, 3]);
    expect(even.flat()).toEqual(order);
    const pyr = distribute(order, 4, "pyramid");
    expect(pyr[0].length).toBeLessThan(pyr[3].length);
    expect(pyr.flat()).toEqual(order);
    expect(distribute([], 3)).toEqual([[], [], []]);
    expect(distribute(order, 0)).toEqual([]);
  });
});

describe("applying a ranking", () => {
  const start = () => ({ ...board(ids(6), ["S", "A", "B"]) });
  it("moves the chosen shows into tiers in order and leaves everything else alone", () => {
    const s0 = tierReducer(start(), { type: "move", id: "6", to: "t-B" });
    const out = tierReducer(s0, { type: "applyRanking", tierIds: ["t-S", "t-A"], groups: [["1", "2"], ["3"]], at: 5 });
    expect(out.tiers[0].items).toEqual(["1", "2"]);
    expect(out.tiers[1].items).toEqual(["3"]);
    expect(out.tiers[2].items).toEqual(["6"]); // untouched
    expect(out.pool).toEqual(["4", "5"]);
    expect(out.items["1"].rankedAt).toBe(5);
  });
  it("never touches locked tiers or shows inside them, and never duplicates", () => {
    let s = tierReducer(start(), { type: "move", id: "1", to: "t-S" });
    s = tierReducer(s, { type: "toggleLock", id: "t-S" });
    const out = tierReducer(s, { type: "applyRanking", tierIds: ["t-S", "t-A"], groups: [["2"], ["1", "3"]] });
    expect(out.tiers[0].items).toEqual(["1"]); // locked tier unchanged
    expect(out.tiers[1].items).toEqual(["3"]);  // "1" is locked in S, so it stays
    expect(out.pool).toContain("2");
    expect(new Set([...out.pool, ...out.tiers.flatMap((t) => t.items)]).size).toBe(6);
  });
  it("is a single undo step and changes nothing when there is nothing to place", () => {
    const l = createList({ id: "main", now: 1, board: start() });
    let s = initStore({ version: 2, lists: { main: l }, deleted: {} });
    s = storeReducer(s, { type: "board", action: { type: "applyRanking", tierIds: ["t-S"], groups: [["1", "2", "3"]] } });
    expect(activeList(s).tiers[0].items).toHaveLength(3);
    s = storeReducer(s, { type: "undo" });
    expect(activeList(s).tiers[0].items).toHaveLength(0);
    const same = tierReducer(start(), { type: "applyRanking", tierIds: ["nope"], groups: [["1"]] });
    expect(same.tiers.flatMap((t) => t.items)).toEqual([]);
  });
});

describe("activity record", () => {
  const list = () => createList({ id: "main", now: 1, board: board(ids(4), ["S", "A"]) });
  it("records moves into tiers and back to unranked, and nothing else", () => {
    const a = list();
    const b = tierReducer(a, { type: "move", id: "1", to: "t-A" });
    expect(diffActivity(a, b, 100)).toEqual([{ t: 100, k: "r", id: "1", to: "A" }]);
    const c = tierReducer(b, { type: "move", id: "1", to: "pool" });
    expect(diffActivity(b, c, 200)).toEqual([{ t: 200, k: "u", id: "1" }]);
    expect(diffActivity(a, tierReducer(a, { type: "renameTier", id: "t-S", name: "X" }), 1)).toEqual([]);
    expect(diffActivity(a, tierReducer(a, { type: "import", list: [item(9)] }), 1)).toEqual([]); // adds live in addedAt
  });
  it("the store records each real edit once, but not cover loading or rejected moves", () => {
    let s = initStore({ version: 2, lists: { main: list() }, deleted: {} });
    s = storeReducer(s, { type: "board", action: { type: "move", id: "2", to: "t-S" }, now: 50 });
    s = storeReducer(s, { type: "board", action: { type: "covers", covers: { 2: { img: "https://x.test/a.jpg" } } }, now: 60 });
    s = storeReducer(s, { type: "board", action: { type: "move", id: "2", to: "t-S" }, now: 70 }); // already there
    expect(activeList(s).activity).toEqual([{ t: 50, k: "r", id: "2", to: "S" }]);
  });
  it("caps its size, drops junk, and survives save, sync validation and export", () => {
    expect(appendActivity(Array(ACTIVITY_LIMIT).fill({ t: 1, k: "u", id: "1" }), [{ t: 2, k: "u", id: "2" }])).toHaveLength(ACTIVITY_LIMIT);
    const l = { ...list(), activity: [{ t: 5, k: "r", id: "1", to: "S" }, { t: -1, k: "r", id: "1" }, { t: 5, k: "z", id: "1" }, "x", { t: 6, k: "u", id: "bad id!" }] };
    const clean = sanitizeList(l).list;
    expect(clean.activity).toEqual([{ t: 5, k: "r", id: "1", to: "S" }]);
    expect(sanitizeWorkspace({ version: 2, lists: { main: l }, deleted: {} }, { strict: true }).ws.lists.main.activity).toHaveLength(1);
    expect(parseImport(JSON.stringify(exportList(clean))).lists[0].activity).toHaveLength(1);
    expect(sanitizeList(list()).list.activity).toBeUndefined();
    expect(sanitizeActivity("nope", () => true, String)).toEqual([]);
  });
});

describe("wrapped", () => {
  const make = () => {
    const b = board(ids(5), ["S", "A"]);
    b.items["1"] = { ...b.items["1"], addedAt: Date.UTC(2026, 0, 10), genres: ["Action"], year: 1999, score: 9 };
    b.items["2"] = { ...b.items["2"], addedAt: Date.UTC(2026, 2, 5), genres: ["Action", "Drama"], year: 2003, score: 0 };
    b.items["3"] = { ...b.items["3"], addedAt: Date.UTC(2025, 5, 1), score: 7 };
    const l = createList({ id: "main", now: 1, board: b });
    l.activity = [
      { t: Date.UTC(2026, 0, 11), k: "r", id: "1", to: "S" }, { t: Date.UTC(2026, 0, 11), k: "r", id: "2", to: "S" },
      { t: Date.UTC(2026, 2, 6), k: "r", id: "3", to: "A" }, { t: Date.UTC(2025, 11, 31), k: "r", id: "4", to: "A" }, { t: Date.UTC(2026, 3, 1), k: "u", id: "2" },
    ];
    return l;
  };
  it("counts only what falls inside the period", () => {
    const w = computeWrapped(make(), yearRange(2026));
    expect(w.addedCount).toBe(2);
    expect(w.rankedCount).toBe(3);
    expect(w.moveCount).toBe(3);
    expect(w.months.map((m) => [m.key, m.added, m.ranked])).toEqual([["2026-01", 1, 2], ["2026-03", 1, 1]]);
    expect(w.tierUse[0]).toEqual({ label: "S", count: 2 });
    expect(w.busiestDay).toEqual({ day: "2026-01-11", count: 2 });
    expect(w.topRated.map((i) => i.id)).toEqual(["1", "3"]); // scored only; the 0 is not a score
    expect(w.genres[0]).toEqual({ label: "Action", count: 2 });
    expect(computeWrapped(make(), dayRange("2026-03-01", "2026-03-31")).addedCount).toBe(1);
  });
  it("says so when the period predates the recording and when there is nothing", () => {
    const l = make();
    expect(trackingStart(l)).toBe(Date.UTC(2025, 5, 1));
    expect(computeWrapped(l, yearRange(2025)).coverage.partial).toBe(true);
    expect(computeWrapped(l, yearRange(2026)).coverage.partial).toBe(false);
    expect(computeWrapped(l, yearRange(2020)).empty).toBe(true);
    const fresh = createList({ id: "x", now: 1, board: board(ids(3)) });
    expect(trackingStart(fresh)).toBeNull();
    expect(computeWrapped(fresh, yearRange(2026))).toMatchObject({ empty: true, coverage: { partial: true, undated: 3 } });
  });
  it("never reports watch dates, hours or past rankings", () => {
    expect(Object.keys(computeWrapped(make(), yearRange(2026))).join()).not.toMatch(/watch|hour|completed|previous/i);
  });
});

describe("swipe discovery", () => {
  const m = (id) => ({ malId: id, title: `T${id}`, genres: [] });
  const list = createList({ now: 1, board: { ...board(["1"]), pool: ["1"] } });
  it("hides what is in the list, skipped, already shown or has no MAL id, and de-duplicates", () => {
    const got = usable([m(1), m(2), m(2), m(3), { title: "no id" }, m(4)], { list, skipped: { 3: { t: 1 } }, seen: new Set([4]) });
    expect(got.map((x) => x.malId)).toEqual([2]);
    expect(usable([m(1)], { list, includeListed: true })).toHaveLength(1);
  });
  it("sends only the filters that are set", () => {
    expect(browseVars({ genre: "", year: "", format: "" }, 2)).toEqual({ page: 2 });
    expect(browseVars({ genre: "Drama", year: "2019", format: "MOVIE" }, 1)).toEqual({ page: 1, genre: "Drama", year: 2019, format: "MOVIE" });
  });
  it("undo: skip is un-skipped; an add is removed only if that swipe added it and it is still untouched", () => {
    expect(undoPlan({ action: "skip", id: "9" }, list)).toEqual({ unskip: "9" });
    expect(undoPlan({ action: "add", id: "1", addedNew: true }, list)).toEqual({ remove: "1" });
    expect(undoPlan({ action: "add", id: "1", addedNew: false }, list)).toEqual({ keep: true }); // was already there
    const ranked = tierReducer(list, { type: "move", id: "1", to: "t-S" });
    expect(undoPlan({ action: "add", id: "1", addedNew: true }, ranked)).toEqual({ keep: true }); // since ranked
  });
  it("browse is cached per filter and page, and a failure is reported, not cached", async () => {
    const media = { id: 11, idMal: 1, type: "ANIME", title: { english: "A" }, genres: [], format: "TV" };
    const client = { query: vi.fn().mockResolvedValueOnce({ Page: { pageInfo: { hasNextPage: true }, media: [media] } }).mockRejectedValueOnce(new Error("boom")) };
    const c = createCatalog({ client, cache: createCache(), fetchImpl: vi.fn() });
    const a = await c.browse({ page: 1, genre: "Drama" });
    await c.browse({ page: 1, genre: "Drama" });
    expect(client.query).toHaveBeenCalledTimes(1);
    expect(a.value).toMatchObject({ hasNext: true, media: [{ malId: 1 }] });
    await expect(c.browse({ page: 2, genre: "Drama" })).rejects.toThrow("boom");
  });
});
