import { describe, expect, it } from "vitest";
import { initStore, storeReducer } from "../src/lib/store.js";
import { createWorkspace, itemCount, mergeWorkspaces, rankedCount } from "../shared/schema.js";
import { item } from "./helpers.js";

const now = 10_000_000;
const run = (s, ...actions) => actions.reduce(storeReducer, s);
const account = () => run(initStore(createWorkspace()),
  { type: "board", action: { type: "import", list: [item(1, 9), item(21, 8)] }, now: now - 5000 },
  { type: "board", action: { type: "autoScore" }, now: now - 4000 }).ws;
const merge = (local, remote) => mergeWorkspaces(local, remote, { now, firstSync: true });

describe("first sync of a browser with an account", () => {
  it("an empty list with a newer timestamp can't wipe saved rankings", () => {
    const local = run(initStore(createWorkspace()), { type: "settings", patch: { scores: true }, now }).ws;
    const out = merge(local, account());
    expect(Object.keys(out.lists)).toEqual(["main"]);
    expect(rankedCount(out.lists.main)).toBe(2);
  });

  it("keeps different local rankings as a second list", () => {
    const local = run(initStore(createWorkspace()), { type: "board", action: { type: "import", list: [item(5)] }, now }).ws;
    const out = merge(local, account());
    expect(rankedCount(out.lists.main)).toBe(2);
    const copy = Object.values(out.lists).find((l) => l.id !== "main");
    expect(copy.title).toContain("from this browser");
    expect(itemCount(copy)).toBe(1);
  });

  it("doesn't duplicate identical data, and keeps local shows when the account is empty", () => {
    const acc = account();
    expect(Object.keys(merge(acc, acc).lists)).toHaveLength(1);
    expect(itemCount(merge(acc, createWorkspace()).lists.main)).toBe(2);
  });

  it("doesn't resurrect an empty default list the account deleted", () => {
    const remote = run(initStore(createWorkspace()), { type: "createList", id: "other", now: now - 100 }, { type: "deleteList", id: "main", now: now - 50 }).ws;
    expect(Object.keys(merge(createWorkspace(), remote).lists)).toEqual(["other"]);
  });
});
