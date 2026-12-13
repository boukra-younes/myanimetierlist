import { beforeEach, describe, expect, it, vi } from "vitest";

import { stores } from "./blobs.js";
vi.mock("@netlify/blobs", async () => await import("./blobs.js"));

process.env.SESSION_SECRET = "test-secret";
const { makeSession } = await import("../netlify/lib/session.mjs");
const { default: handler } = await import("../netlify/functions/tierlist.mjs");
const { createWorkspace, createList } = await import("../shared/schema.js");
const { board } = await import("./helpers.js");

const cookieFor = (id) => makeSession({ id, name: `user${id}` }).split(";")[0];
const call = (method, path = "/api/tierlist", { body, user = "1", raw } = {}) =>
  handler(new Request(`https://site.test${path}`, {
    method,
    headers: { ...(user ? { cookie: cookieFor(user) } : {}), "content-type": "application/json" },
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
  }));

const wsWith = (ids, updatedAt = 1000) => {
  const w = createWorkspace();
  w.lists.main = createList({ id: "main", now: updatedAt, createdAt: 0, board: board(ids) });
  return w;
};

beforeEach(() => stores.clear());

describe("/api/tierlist", () => {
  it("requires a login", async () => {
    expect((await call("GET", undefined, { user: null })).status).toBe(401);
    expect((await call("PUT", undefined, { user: null, body: {} })).status).toBe(401);
    expect((await call("GET", "/api/tierlist/backups", { user: null })).status).toBe(401);
  });

  it("404s when nothing is saved, then round-trips a workspace", async () => {
    expect((await call("GET")).status).toBe(404);
    const put = await call("PUT", undefined, { body: { baseRev: 0, workspace: wsWith([1, 2]) } });
    expect(put.status).toBe(200);
    expect((await put.json()).rev).toBe(1);
    const got = await (await call("GET")).json();
    expect(got.rev).toBe(1);
    expect(Object.keys(got.workspace.lists.main.items)).toEqual(["1", "2"]);
  });

  it("keeps each account's data separate", async () => {
    await call("PUT", undefined, { user: "1", body: { baseRev: 0, workspace: wsWith([1]) } });
    expect((await call("GET", undefined, { user: "2" })).status).toBe(404);
  });

  it("returns 409 with the current copy when the revision is stale", async () => {
    await call("PUT", undefined, { body: { baseRev: 0, workspace: wsWith([1]) } });
    await call("PUT", undefined, { body: { baseRev: 1, workspace: wsWith([1, 2]) } });
    const stale = await call("PUT", undefined, { body: { baseRev: 1, workspace: wsWith([9]) } });
    expect(stale.status).toBe(409);
    const j = await stale.json();
    expect(j.rev).toBe(2);
    expect(Object.keys(j.workspace.lists.main.items)).toEqual(["1", "2"]);
    expect(Object.keys((await (await call("GET")).json()).workspace.lists.main.items)).toEqual(["1", "2"]); // not overwritten
  });

  it("two saves racing from the same revision: exactly one wins, the other gets a conflict", async () => {
    await call("PUT", undefined, { body: { baseRev: 0, workspace: wsWith([1]) } });
    const [a, b] = await Promise.all([
      call("PUT", undefined, { body: { baseRev: 1, workspace: wsWith([1, 2]) } }),
      call("PUT", undefined, { body: { baseRev: 1, workspace: wsWith([1, 3]) } }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect((await (await call("GET")).json()).rev).toBe(2);
  });

  it("\"Back up now\" snapshots what is saved, needs a login and something saved", async () => {
    expect((await call("POST", "/api/tierlist/backups")).status).toBe(404);
    await call("PUT", undefined, { body: { baseRev: 0, workspace: wsWith([1]) } });
    expect((await call("POST", "/api/tierlist/backups", { user: null })).status).toBe(401);
    expect((await call("POST", "/api/tierlist/backups")).status).toBe(200);
    expect((await (await call("GET", "/api/tierlist/backups")).json()).backups).toHaveLength(1);
  });

  it("rejects bad input", async () => {
    expect((await call("PUT", undefined, { raw: "{nope" })).status).toBe(400);
    expect((await call("PUT", undefined, { raw: "null" })).status).toBe(400);
    expect((await call("PUT", undefined, { body: { workspace: wsWith([1]) } })).status).toBe(400); // no baseRev
    expect((await call("PUT", undefined, { body: { baseRev: 0, workspace: { version: 2, lists: { a: { items: 1 } } } } })).status).toBe(400);
    expect((await call("PUT", undefined, { body: { baseRev: 0, workspace: "x" } })).status).toBe(400);
    expect((await call("PUT", undefined, { raw: "x".repeat(7 * 1024 * 1024) })).status).toBe(413);
    expect((await call("DELETE")).status).toBe(405);
  });

  it("sanitises what it stores and never stores a public list", async () => {
    const w = wsWith([1]);
    w.lists.main.visibility = "public";
    w.lists.main.items["1"].img = "javascript:alert(1)";
    w.lists.main.evil = "<script>";
    await call("PUT", undefined, { body: { baseRev: 0, workspace: w } });
    const saved = (await (await call("GET")).json()).workspace.lists.main;
    expect(saved.visibility).toBe("private");
    expect(saved.items["1"].img).toBeUndefined();
    expect(saved.evil).toBeUndefined();
  });

  it("migrates data saved by the previous version and snapshots it before overwriting", async () => {
    const legacy = { ...board([1, 2, 3]), savedAt: "2026-05-01T00:00:00.000Z" };
    stores.set("tierlists", new Map([["mal-1", { v: legacy, e: "legacy" }]]));
    const got = await (await call("GET")).json();
    expect(got.rev).toBe(0);
    expect(Object.keys(got.workspace.lists.main.items)).toHaveLength(3);
    expect(got.workspace.lists.main.updatedAt).toBe(Date.parse(legacy.savedAt));

    expect((await call("PUT", undefined, { body: { baseRev: 0, workspace: got.workspace } })).status).toBe(200);
    const backups = await (await call("GET", "/api/tierlist/backups")).json();
    expect(backups.backups).toHaveLength(1);
    expect(backups.backups[0]).toMatchObject({ lists: 1, items: 3 });
    const restored = await (await call("GET", `/api/tierlist/backups?id=${backups.backups[0].id}`)).json();
    expect(Object.keys(restored.workspace.lists.main.items)).toHaveLength(3);
  });

  it("an out-of-date page (old save format) cannot overwrite v2 data", async () => {
    await call("PUT", undefined, { body: { baseRev: 0, workspace: wsWith([1, 2]) } });
    const old = await call("PUT", undefined, { body: board([9]) });
    expect(old.status).toBe(409);
    expect(Object.keys((await (await call("GET")).json()).workspace.lists.main.items)).toEqual(["1", "2"]);
  });

  it("still accepts the old save format before any v2 save exists", async () => {
    expect((await call("PUT", undefined, { body: board([9]) })).status).toBe(200);
    expect((await call("GET")).status).toBe(200);
  });
});

describe("snapshots", () => {
  it("are rate limited, but a big drop in anime forces one", async () => {
    const big = wsWith(Array.from({ length: 20 }, (_, i) => i + 1));
    await call("PUT", undefined, { body: { baseRev: 0, workspace: big } }); // first save: nothing to snapshot
    await call("PUT", undefined, { body: { baseRev: 1, workspace: big } }); // overwrites rev 1 -> first snapshot
    await call("PUT", undefined, { body: { baseRev: 2, workspace: big } }); // within 30 min -> none
    expect((await (await call("GET", "/api/tierlist/backups")).json()).backups).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 5));
    await call("PUT", undefined, { body: { baseRev: 3, workspace: wsWith([1]) } }); // 20 -> 1 anime
    const list = (await (await call("GET", "/api/tierlist/backups")).json()).backups;
    expect(list).toHaveLength(2);
    expect(list[0].items).toBe(20); // newest first, and it holds the pre-wipe data
  });

  it("only ever show the caller's own backups, and reject odd ids", async () => {
    await call("PUT", undefined, { user: "1", body: { baseRev: 0, workspace: wsWith([1]) } });
    await call("PUT", undefined, { user: "1", body: { baseRev: 1, workspace: wsWith([1, 2]) } });
    const mine = (await (await call("GET", "/api/tierlist/backups", { user: "1" })).json()).backups;
    expect(mine).toHaveLength(1);
    expect((await (await call("GET", "/api/tierlist/backups", { user: "2" })).json()).backups).toHaveLength(0);
    expect((await call("GET", `/api/tierlist/backups?id=${mine[0].id}`, { user: "2" })).status).toBe(404);
    expect((await call("GET", "/api/tierlist/backups?id=../1")).status).toBe(404);
    expect((await call("DELETE", "/api/tierlist/backups")).status).toBe(405);
  });

  it("keep only the newest 10", async () => {
    const small = wsWith([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    let rev = 0;
    for (let i = 0; i < 16; i++) {
      // alternate big and tiny so every second save looks like a big drop and forces a snapshot
      const ws = i % 2 ? wsWith([1]) : small;
      const r = await call("PUT", undefined, { body: { baseRev: rev, workspace: ws } });
      rev = (await r.json()).rev;
      await new Promise((res) => setTimeout(res, 2));
    }
    expect((await (await call("GET", "/api/tierlist/backups")).json()).backups.length).toBeLessThanOrEqual(10);
  });
});
