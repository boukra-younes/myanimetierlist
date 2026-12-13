import { beforeEach, describe, expect, it, vi } from "vitest";
import { getStore, stores } from "./blobs.js";
vi.mock("@netlify/blobs", async () => await import("./blobs.js"));
import community from "../netlify/functions/community.mjs";
import share from "../netlify/functions/share.mjs";
import { makeSession } from "../netlify/lib/session.mjs";
import { compareLists, publicIdFrom } from "../src/lib/compare.js";
import { createList } from "../shared/schema.js";
import { board } from "./helpers.js";

process.env.SESSION_SECRET = "test-secret";
const cookie = (id, name) => makeSession({ id, name }).split(";")[0];
const ann = cookie("1", "Ann");
const bob = cookie("2", "Bob");
const req = (path, { as, body, origin } = {}) => new Request(`https://x.test${path}`, {
  method: body ? "POST" : "GET",
  headers: { ...(as ? { cookie: as } : {}), ...(body ? { "content-type": "application/json" } : {}), ...(origin ? { origin } : {}) },
  body: body && JSON.stringify(body),
});
const call = async (fn, path, opts) => { const r = await fn(req(path, opts)); return { status: r.status, data: await r.json() }; };

async function seed(userId, as, options = {}) {
  const b = board([1, 2]);
  b.tiers[0].items = ["1"]; b.pool = ["2"];
  const list = createList({ id: "main", title: `List of ${userId}`, now: Date.now(), board: b });
  await getStore({ name: "tierlists" }).setJSON(`mal-${userId}`, { version: 2, rev: 1, workspace: { version: 2, lists: { main: list }, deleted: {} } });
  return (await call(share, "/api/share", { as, body: { listId: "main", enabled: true, ...options } })).data.share;
}

beforeEach(() => stores.clear());

describe("community privacy and discovery", () => {
  it("lists only what owners opted in to, without account ids", async () => {
    await seed("1", ann); // link sharing only
    const b = await seed("2", bob, { listed: true, showCreator: false });
    const { data } = await call(community, "/api/community?sort=recent");
    expect(data.lists.map((l) => [l.id, l.creator])).toEqual([[b.id, null]]);
    expect(JSON.stringify(data)).not.toMatch(/ownerId|listId|Bob/);
    await call(share, "/api/share", { as: bob, body: { listId: "main", enabled: false } });
    expect((await call(community, "/api/community")).data.total).toBe(0);
  });

  it("profiles are opt-in and never link anonymous lists", async () => {
    await seed("1", ann, { listed: true, showCreator: false });
    expect((await call(community, "/api/profile?name=Ann")).status).toBe(404);
    await call(community, "/api/profile", { as: ann, body: { enabled: true, bio: "hi" } });
    const { data } = await call(community, "/api/profile?name=ann");
    expect([data.bio, data.lists]).toEqual(["hi", []]);
  });

  it("needs a login and a same-site request to change anything", async () => {
    expect((await call(community, "/api/favorites")).status).toBe(401);
    expect((await call(community, "/api/profile", { as: ann, origin: "https://evil.test", body: { enabled: true, bio: "" } })).status).toBe(403);
    expect((await call(community, "/api/favorites", { as: ann, body: { id: "../x", on: true } })).status).toBe(400);
  });

  it("saves a favorite once, counts it, and hides details once unpublished", async () => {
    const b = await seed("2", bob, { listed: true });
    for (let i = 0; i < 2; i++) await call(community, "/api/favorites", { as: ann, body: { id: b.id, on: true } });
    expect((await call(community, "/api/community?sort=favorites")).data.lists[0].favorites).toBe(1);
    await call(share, "/api/share", { as: bob, body: { listId: "main", enabled: false } });
    expect((await call(community, "/api/favorites", { as: ann })).data.favorites).toEqual([{ id: b.id, at: expect.any(Number), list: null }]);
    await call(community, "/api/favorites", { as: ann, body: { id: b.id, on: false } });
    expect([...stores.get("favorites").keys()]).toEqual([]);
  });

  it("trending needs two different people", async () => {
    await seed("1", ann, { listed: true });
    expect((await call(community, "/api/community/trending")).data.anime).toEqual([]);
    await seed("2", bob, { listed: true });
    expect((await call(community, "/api/community/trending")).data.anime).toMatchObject([{ id: "1", people: 2 }]);
  });
});

describe("comparison", () => {
  const view = (tiers, unranked = []) => ({ tiers: tiers.map((ids, i) => ({ name: `T${i}`, color: "#000000", items: ids.map((id) => ({ id })) })), unranked: unranked.map((id) => ({ id })) });

  it("normalises different tier counts and leaves unranked out of the score", () => {
    const r = compareLists(view([["1"], ["2"], [], [], ["3"]], ["4", "5"]), view([["1"], [], ["2"], [], [], []], ["3", "4"]));
    expect(r.agree.map((s) => s.id)).toEqual(["1"]);
    expect(r.disagree.map((s) => s.id)).toEqual(["2"]);
    expect(r.unrankedShared.map((s) => s.id).sort()).toEqual(["3", "4"]);
    expect([r.agreement, r.favorites.length, r.onlyA.length, r.onlyB.length]).toEqual([93, 1, 1, 0]);
    expect(compareLists(view([]), view([])).agreement).toBeNull();
  });

  it("reads ids from links", () => {
    const id = "a".repeat(22);
    expect([publicIdFrom(`https://x.test/s/${id}`), publicIdFrom(id), publicIdFrom("nope")]).toEqual([id, id, null]);
  });
});
