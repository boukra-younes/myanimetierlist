import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@netlify/blobs", () => import("./blobs.js"));
process.env.SESSION_SECRET = "test-secret";
const { stores } = await import("./blobs.js");
const { makeSession } = await import("../netlify/lib/session.mjs");
const { default: tierlist } = await import("../netlify/functions/tierlist.mjs");
const { default: share } = await import("../netlify/functions/share.mjs");
const { createWorkspace, createList } = await import("../shared/schema.js");
const { board } = await import("./helpers.js");

const cookieFor = (id) => makeSession({ id, name: `user${id}` }).split(";")[0];
const req = (method, path, { user = "1", body, raw, headers = {} } = {}) =>
  new Request(`https://site.test${path}`, {
    method,
    headers: { ...(user ? { cookie: cookieFor(user) } : {}), "content-type": "application/json", ...headers },
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
  });

async function save(user, ws) {
  const cur = await tierlist(req("GET", "/api/tierlist", { user }));
  const baseRev = cur.ok ? (await cur.json()).rev : 0;
  const r = await tierlist(req("PUT", "/api/tierlist", { user, body: { baseRev, workspace: ws } }));
  expect(r.status).toBe(200);
}
function workspace() {
  const ws = createWorkspace();
  const b = board([1, 2, 3]);
  b.tiers[0].items = ["1"];
  b.pool = ["2", "3"];
  b.items[1].img = "https://cdn.myanimelist.net/images/anime/1.jpg";
  ws.lists.main = createList({ id: "main", title: "Public one", now: 1000, board: b });
  ws.lists.secret = createList({ id: "secret", title: "Secret list", now: 1000, board: board([99]) });
  return ws;
}
const publish = (body, opts) => share(req("POST", "/api/share", { body, ...opts }));
const view = (id) => share(req("GET", `/api/public?id=${id}`, { user: null }));
const publishMain = async (extra = {}) => (await (await publish({ listId: "main", enabled: true, ...extra })).json()).share;

beforeEach(async () => { stores.clear(); await save("1", workspace()); });

describe("publishing", () => {
  it("needs a login", async () => {
    expect((await publish({ listId: "main", enabled: true }, { user: null })).status).toBe(401);
    expect((await share(req("GET", "/api/share", { user: null }))).status).toBe(401);
  });

  it("only publishes lists the caller owns", async () => {
    expect((await publish({ listId: "main", enabled: true }, { user: "2" })).status).toBe(404);
    expect((await publish({ listId: "__proto__", enabled: true })).status).toBe(404);
  });

  it("can't be used to switch off or take over someone else's share", async () => {
    const mine = await publishMain();
    await save("2", workspace());
    const theirs = (await (await publish({ listId: "main", enabled: false }, { user: "2" })).json()).share;
    expect(theirs.id).not.toBe(mine.id);
    expect((await view(mine.id)).status).toBe(200);
  });

  it("validates the payload and refuses cross-site requests", async () => {
    for (const body of [null, [], { listId: "main" }, { listId: "main", enabled: "yes" }, { listId: "main", enabled: true, id: "x".repeat(22) }, { listId: "main", enabled: true, showScores: 1 }]) {
      expect((await publish(body)).status).toBe(400);
    }
    expect((await publish(undefined, { raw: "x".repeat(3000) })).status).toBe(413);
    expect((await publish({ listId: "main", enabled: true }, { headers: { origin: "https://evil.test" } })).status).toBe(403);
    expect((await publish({ listId: "main", enabled: true }, { headers: { "content-type": "text/plain" } })).status).toBe(415);
  });

  it("gives a long random id that survives off / on", async () => {
    const a = await publishMain();
    expect(a.id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    await publish({ listId: "main", enabled: false });
    expect((await view(a.id)).status).toBe(404);
    expect((await publishMain()).id).toBe(a.id);
    expect((await view(a.id)).status).toBe(200);
  });
});

describe("public view", () => {
  it("works without a login and returns only that list, without ids or account details", async () => {
    const { id } = await publishMain();
    const r = await view(id);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const data = await r.json();
    expect(Object.keys(data).sort()).toEqual(["background", "creator", "description", "showTitles", "tiers", "title", "unranked"]);
    expect(data.creator).toBe("user1");
    expect(data.tiers[0].items).toEqual([{ id: "1", title: "Show 1", img: "https://cdn.myanimelist.net/images/anime/1.jpg" }]);
    expect(data.unranked).toEqual([]);
    expect(JSON.stringify(data)).not.toMatch(/Secret|Show 99|Completed|ownerId/);
  });

  it("respects the display settings", async () => {
    const { id } = await publishMain({ showTitles: false, showScores: true, showCreator: false, showUnranked: true });
    const data = await (await view(id)).json();
    expect(data.creator).toBeNull();
    expect(data.tiers[0].items[0]).toEqual({ id: "1", img: expect.any(String), score: 10 });
    expect(data.unranked.map((c) => c.title)).toEqual(["Show 2", "Show 3"]); // no artwork, so named
  });

  it("404s for unknown, malformed and deleted lists", async () => {
    const { id } = await publishMain();
    expect((await view("A".repeat(22))).status).toBe(404);
    expect((await view("../tierlists")).status).toBe(404);
    const ws = workspace();
    delete ws.lists.main;
    ws.deleted = { main: Date.now() };
    await save("1", ws);
    expect((await view(id)).status).toBe(404);
  });

  it("is read only", async () => {
    expect((await share(req("POST", "/api/public?id=x", { body: {} }))).status).toBe(405);
  });
});
