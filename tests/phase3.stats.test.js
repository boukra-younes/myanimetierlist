import { describe, expect, it } from "vitest";
import { computeAllStats, computeInsights, computeStats, expectedTierIndex, histogram } from "../src/lib/stats.js";
import { createList, sanitizeBoard } from "../shared/schema.js";
import { tierReducer } from "../src/lib/tierState.js";
import { board, item } from "./helpers.js";

const build = (rows, tiers = ["S", "A", "B"]) => {
  const b = board([], tiers);
  for (const [id, extra, tier] of rows) {
    b.items[id] = { ...item(id, extra.score ?? 0), ...extra };
    if (tier) b.tiers.find((t) => t.name === tier).items.push(String(id)); else b.pool.push(String(id));
  }
  return createList({ now: 1, board: b });
};

describe("computeStats", () => {
  it("handles an empty list", () => {
    const s = computeStats(createList({ now: 1 }));
    expect(s).toMatchObject({ total: 0, ranked: 0, unranked: 0, rankedPercent: 0, averageScore: null, scoredCount: 0 });
    expect(s.mostTiers).toEqual([]);
    expect(s.histogram.every((b) => b.count === 0)).toBe(true);
  });

  it("never treats a missing score as zero", () => {
    const l = build([[1, { score: 8 }, "S"], [2, { score: 0 }, "S"], [3, { score: 6 }, "A"]]);
    const s = computeStats(l);
    expect(s.averageScore).toBe(7);
    expect(s.scoredCount).toBe(2);
    expect(s.unscoredCount).toBe(1);
    expect(s.tiers[0]).toMatchObject({ count: 2, averageScore: 8, scoredCount: 1 });
    expect(s.tiers[2]).toMatchObject({ count: 0, averageScore: null });
    expect(s.histogram.reduce((n, b) => n + b.count, 0)).toBe(2);
  });

  it("computes exact percentages and most/least populated tiers (reporting ties)", () => {
    const l = build([[1, {}, "S"], [2, {}, "S"], [3, {}, "A"], [4, {}, "B"], [5, {}, null]]);
    const s = computeStats(l);
    expect([s.total, s.ranked, s.unranked]).toEqual([5, 4, 1]);
    expect(s.rankedPercent).toBe(80);
    expect(s.tiers.map((t) => t.percent)).toEqual([50, 25, 25]);
    expect(s.mostTiers.map((t) => t.name)).toEqual(["S"]);
    expect(s.leastTiers.map((t) => t.name)).toEqual(["A", "B"]);
  });

  it("uses the user's own tier names and counts", () => {
    const s = computeStats(build([[1, {}, "Gems"], [2, {}, "Meh"]], ["Gems", "Meh"]));
    expect(s.tiers.map((t) => t.name)).toEqual(["Gems", "Meh"]);
    expect(s.tiers.map((t) => t.percent)).toEqual([50, 50]);
  });

  it("counts metadata only where it is known, and says how many are known", () => {
    const l = build([[1, { genres: ["Action", "Drama"], year: 1999, format: "TV", studios: ["Bones"] }, "S"], [2, { genres: ["Action"] }, null], [3, {}, null]]);
    const s = computeStats(l);
    expect(s.genres).toEqual([{ label: "Action", count: 2 }, { label: "Drama", count: 1 }]);
    expect([s.genreKnown, s.yearKnown, s.formatKnown, s.studioKnown]).toEqual([2, 1, 1, 1]);
    expect(s.decades).toEqual([{ label: "1990s", count: 1 }]);
    expect(s.formats).toEqual([{ label: "TV", count: 1 }]);
  });

  it("keeps format and studios when a board is saved and loaded", () => {
    const b = sanitizeBoard({ items: { 1: { id: "1", title: "A", score: 0, status: "", format: "MOVIE", studios: ["Ghibli", "Ghibli", ""] } }, pool: ["1"], tiers: [] }).board;
    expect(b.items["1"]).toMatchObject({ format: "MOVIE", studios: ["Ghibli"] });
    expect(sanitizeBoard({ items: { 1: { id: "1", title: "A", format: "<b>", studios: "x" } }, pool: ["1"], tiers: [] }).board.items["1"].format).toBeUndefined();
  });

  it("handles 5000 shows", () => {
    const rows = Array.from({ length: 5000 }, (_, i) => [i + 1, { score: i % 11, genres: ["G" + (i % 20)], year: 1980 + (i % 40) }, i % 2 ? "S" : null]);
    const t0 = performance.now();
    const s = computeStats(build(rows));
    expect(s.total).toBe(5000);
    expect(computeInsights(build(rows)).enough).toBe(true);
    expect(performance.now() - t0).toBeLessThan(1500);
  });
});

describe("all lists", () => {
  it("counts each anime once and reports per-list progress", () => {
    const a = build([[1, { score: 9 }, "S"], [2, { score: 5 }, null]]);
    const b = createList({ now: 1, id: "b", board: { items: { 1: item(1, 9), 3: item(3, 0) }, pool: ["3"], tiers: [{ id: "x", name: "Top", color: "#fff", items: ["1"] }] } });
    const s = computeAllStats([a, b]);
    expect([s.total, s.placements, s.ranked, s.unranked]).toEqual([3, 4, 1, 2]);
    expect(s.averageScore).toBeCloseTo(7);
    expect(s.perList.map((l) => [l.ranked, l.total])).toEqual([[1, 2], [1, 2]]);
  });
  it("is fine with no lists' items", () => {
    expect(computeAllStats([createList({ now: 1 })])).toMatchObject({ total: 0, averageScore: null });
  });
});

describe("insights", () => {
  it("maps scores to the user's own tiers", () => {
    expect([10, 1, 5].map((s) => expectedTierIndex(s, 6))).toEqual([0, 5, 3]);
    expect(expectedTierIndex(7, 1)).toBe(0);
  });

  it("needs enough data and at least two tiers", () => {
    expect(computeInsights(build([[1, {}, "S"]])).enough).toBe(false);
    expect(computeInsights(build([[1, { score: 9 }, "S"], [2, {}, "S"], [3, {}, "S"], [4, {}, "S"], [5, {}, "S"]], ["S"])).enough).toBe(false);
  });

  it("finds anime ranked higher / lower than their score suggests, ignoring unscored ones", () => {
    const rows = [
      [1, { score: 3 }, "S"], [2, { score: 10 }, "B"], [3, { score: 9 }, "S"], [4, { score: 5 }, "A"], [5, { score: 0 }, "S"], [6, { score: 1 }, "B"],
    ];
    const ins = computeInsights(build(rows));
    expect(ins.higher.map((g) => g.item.id)).toEqual(["1"]);
    expect(ins.lower.map((g) => g.item.id)).toEqual(["2"]);
    expect(ins.scoredRanked).toBe(5);
  });

  it("reports genres of the top and bottom tiers only when it has genre data, and decades", () => {
    const rows = [1, 2, 3, 4, 5].map((i) => [i, { score: 9, genres: ["Action"], year: 1995 }, "S"])
      .concat([6, 7, 8, 9, 10].map((i) => [i, { score: 3, genres: ["Romance"], year: 2005 }, "B"]));
    const ins = computeInsights(build(rows));
    expect(ins.topGenres.genres[0]).toMatchObject({ label: "Action", count: 5, percent: 100 });
    expect(ins.bottomGenres.genres[0].label).toBe("Romance");
    expect(ins.topAverage).toBe(9);
    expect(ins.bottomAverage).toBe(3);
    expect(ins.decades.map((d) => [d.label, d.count, d.averagePosition])).toEqual([["1990s", 5, 1], ["2000s", 5, 3]]);
    const noGenres = computeInsights(build([1, 2, 3, 4, 5, 6].map((i) => [i, {}, i % 2 ? "S" : "B"])));
    expect(noGenres.topGenres.genres).toEqual([]);
    expect(noGenres.topGenres.shows).toBe(0);
  });

  it("filtering and statistics never change the list", () => {
    const l = build([[1, { score: 5 }, "S"]]);
    const before = JSON.stringify(l);
    computeStats(l); computeInsights(l); computeAllStats([l]);
    expect(JSON.stringify(l)).toBe(before);
    expect(tierReducer(l, { type: "noop" })).toBe(l);
  });

  it("histogram ignores out-of-range scores", () => {
    expect(histogram([0, 11, 5, 5, 10]).filter((b) => b.count).map((b) => [b.score, b.count])).toEqual([[5, 2], [10, 1]]);
  });
});
