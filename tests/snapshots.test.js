import { describe, expect, it } from "vitest";
import { LOCAL_EVERY_MS, LOCAL_KEEP, planSnapshot } from "../src/lib/snapshots.js";
import { createWorkspace } from "../shared/schema.js";
import { board } from "./helpers.js";

// `tag` goes into the title so tests can build states with genuinely different content
const wsWith = (n, updatedAt = 1, tag = "") => {
  const ws = createWorkspace();
  ws.lists.main = { ...ws.lists.main, ...board(Array.from({ length: n }, (_, i) => i + 1)), title: `list ${tag}`, updatedAt };
  return ws;
};

describe("planSnapshot", () => {
  it("ignores empty workspaces", () => {
    const s = [];
    expect(planSnapshot(s, createWorkspace(), wsWith(3), 1e9)).toBe(s);
  });

  it("snapshots the state before the first change", () => {
    const prev = wsWith(5, 10);
    const out = planSnapshot([], prev, wsWith(5, 11), 1e9);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ items: 5, lists: 1, at: 1e9 });
    expect(out[0].ws).toBe(prev);
  });

  it("is rate limited, but a big drop forces one", () => {
    const first = planSnapshot([], wsWith(20, 10, "a"), wsWith(20, 11, "b"), 1e9);
    const soon = 1e9 + 1000;
    expect(planSnapshot(first, wsWith(20, 11, "b"), wsWith(20, 12, "c"), soon)).toBe(first);
    const forced = planSnapshot(first, wsWith(20, 12, "c"), wsWith(2, 13, "d"), soon);
    expect(forced).toHaveLength(2);
    expect(forced[0].items).toBe(20);
  });

  it("snapshots again after the interval", () => {
    const first = planSnapshot([], wsWith(5, 10, "a"), wsWith(5, 11, "b"), 1e9);
    expect(planSnapshot(first, wsWith(5, 11, "b"), wsWith(5, 12, "c"), 1e9 + LOCAL_EVERY_MS + 1)).toHaveLength(2);
  });

  it("does not store the same state twice", () => {
    const first = planSnapshot([], wsWith(5, 10, "a"), wsWith(5, 11, "b"), 1e9);
    expect(planSnapshot(first, wsWith(5, 10, "a"), wsWith(5, 11, "b"), 1e9 + LOCAL_EVERY_MS * 2)).toBe(first);
  });

  it("treats an undo/redo round trip (same content, newer timestamps) as the same snapshot", () => {
    const first = planSnapshot([], wsWith(20, 10), wsWith(0, 11), 1e9);
    expect(planSnapshot(first, wsWith(20, 99), wsWith(0, 100), 1e9 + 5)).toBe(first);
  });

  it("keeps only the newest few", () => {
    let snaps = [];
    for (let i = 0; i < LOCAL_KEEP + 4; i++) snaps = planSnapshot(snaps, wsWith(5, i + 1, `s${i}`), wsWith(5, i + 2, `s${i + 1}`), 1e9 + i * (LOCAL_EVERY_MS + 1));
    expect(snaps).toHaveLength(LOCAL_KEEP);
    expect(snaps[0].at).toBeGreaterThan(snaps[LOCAL_KEEP - 1].at);
  });
});
