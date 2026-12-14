import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stores } from "./blobs.js";
vi.mock("@netlify/blobs", async () => await import("./blobs.js"));

process.env.SESSION_SECRET = "test-secret";
process.env.MAL_CLIENT_ID = "cid";
process.env.MAL_CLIENT_SECRET = "csecret";
const { makeSession, makeTokens, readSession, readTokens, sameSite } = await import("../netlify/lib/session.mjs");
const { default: auth } = await import("../netlify/functions/auth.mjs");
const { default: mallist } = await import("../netlify/functions/mallist.mjs");
const { default: img } = await import("../netlify/functions/img.mjs");
const { default: tierlist } = await import("../netlify/functions/tierlist.mjs");

const C = (setCookie) => setCookie.split(";")[0];
const sess = C(makeSession({ id: "7", name: "me" }));
const tok = C(makeTokens({ a: "ACCESS", r: "REFRESH", exp: Date.now() + 1e6 }));
const req = (path, init = {}) => new Request(`https://site.test${path}`, init);
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
beforeEach(() => stores.clear());

describe("session cookies", () => {
  const mk = (cookie) => req("/", { headers: { cookie } });
  it("round-trips and rejects tampering", () => {
    expect(readSession(mk(sess))?.id).toBe("7");
    const [p, s] = sess.replace("session=", "").split(".");
    const forged = Buffer.from(JSON.stringify({ id: "8", name: "x", exp: Date.now() + 1e9 })).toString("base64url");
    expect(readSession(mk(`session=${forged}.${s}`))).toBeNull();
    expect(readSession(mk(`session=${p}.`))).toBeNull();
    expect(readTokens(mk(`mal_tok=${forged}.${s}`))).toBeNull();
  });
  it("sets HttpOnly, Secure, SameSite cookies", () => {
    for (const c of [makeSession({ id: "1", name: "a" }), makeTokens({ a: "x" })]) expect(c).toMatch(/HttpOnly; Secure; SameSite=Lax/);
  });
  it("a session signed with another secret is refused", async () => {
    process.env.SESSION_SECRET = "other";
    expect(readSession(mk(sess))).toBeNull();
    process.env.SESSION_SECRET = "test-secret";
  });
  it("sameSite accepts same origin and rejects cross-site", () => {
    const r = (h) => req("/x", { method: "POST", headers: h });
    expect(sameSite(r({ origin: "https://site.test" }))).toBe(true);
    expect(sameSite(r({ origin: "https://evil.test" }))).toBe(false);
    expect(sameSite(r({ "sec-fetch-site": "cross-site" }))).toBe(false);
    expect(sameSite(r({ "sec-fetch-site": "same-origin" }))).toBe(true);
  });
});

describe("/api auth", () => {
  it("login redirects to MAL with PKCE + state and never leaks the secret", async () => {
    const r = await auth(req("/api/login"));
    const loc = r.headers.get("location");
    expect(loc).toContain("myanimelist.net/v1/oauth2/authorize");
    expect(loc).toContain("client_id=cid");
    expect(loc).not.toContain("csecret");
    expect(r.headers.get("set-cookie")).toMatch(/mal_oauth=.*HttpOnly/);
  });
  it("callback refuses a missing/mismatched state", async () => {
    const r = await auth(req("/api/callback?code=x&state=nope", { headers: { cookie: "mal_oauth=abc.verifier" } }));
    expect(r.headers.get("location")).toContain("login=error");
  });
  it("callback exchanges the code, stores tokens in a cookie, not in the redirect", async () => {
    globalThis.fetch = vi.fn(async (u) => String(u).includes("oauth2/token")
      ? Response.json({ access_token: "AT", refresh_token: "RT", expires_in: 3600 })
      : Response.json({ id: 42, name: "kit" }));
    const r = await auth(req("/api/callback?code=c&state=st", { headers: { cookie: "mal_oauth=st.ver" } }));
    expect(r.headers.get("location")).toContain("login=ok");
    expect(r.headers.get("location")).not.toMatch(/AT|RT/);
    const sent = new URLSearchParams(globalThis.fetch.mock.calls[0][1].body);
    expect(sent.get("code_verifier")).toBe("ver");
    const cookies = r.headers.getSetCookie().join("\n");
    expect(cookies).toMatch(/session=/); expect(cookies).toMatch(/mal_tok=/);
    expect(cookies).not.toContain("csecret");
  });
  it("logout clears both the session and the MAL token cookie", async () => {
    const cookies = (await auth(req("/api/logout"))).headers.getSetCookie().join("\n");
    expect(cookies).toMatch(/session=; .*Max-Age=0/); expect(cookies).toMatch(/mal_tok=; .*Max-Age=0/);
  });
  it("/api/me is 401 without a login and never includes tokens", async () => {
    expect((await auth(req("/api/me"))).status).toBe(401);
    const ok = await auth(req("/api/me", { headers: { cookie: `${sess}; ${tok}` } }));
    expect(JSON.stringify(await ok.json())).not.toMatch(/ACCESS|REFRESH/);
  });
});

describe("/api/mallist", () => {
  const post = (body, headers = {}) => mallist(req("/api/mallist", { method: "POST", headers: { cookie: `${sess}; ${tok}`, "content-type": "application/json", ...headers }, body: JSON.stringify(body) }));
  it("requires login and rejects cross-site and bad input", async () => {
    expect((await mallist(req("/api/mallist", { method: "POST", body: "{}" }))).status).toBe(401);
    expect((await post({ id: "1", score: 5 }, { origin: "https://evil.test" })).status).toBe(403);
    expect((await post({ id: "1", score: 5 }, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await post({ id: "abc", score: 5 })).status).toBe(400);
    expect((await post({ id: "1", score: 11 })).status).toBe(400);
    expect((await post({ id: "1", status: "hacked" })).status).toBe(400);
    expect((await post({ id: "1" })).status).toBe(400);
    expect((await mallist(req("/api/mallist"))).status).toBe(405);
  });
  it("forwards a valid change to MAL with the user's own token", async () => {
    globalThis.fetch = vi.fn(async () => Response.json({ status: "completed", score: 8 }));
    const r = await post({ id: "5114", status: "completed", score: 8 });
    expect(r.status).toBe(200);
    const [url, init] = globalThis.fetch.mock.calls[0];
    expect(url).toContain("/anime/5114/my_list_status");
    expect(init.headers.Authorization).toBe("Bearer ACCESS");
  });
  it("reports a MAL failure instead of pretending it worked", async () => {
    globalThis.fetch = vi.fn(async () => new Response("no", { status: 500 }));
    expect((await post({ id: "1", score: 3 })).status).toBe(502);
  });
});

describe("/api/img", () => {
  it("only relays the two artwork hosts, over https, without redirects", async () => {
    for (const u of ["https://evil.test/a.png", "http://cdn.myanimelist.net/a.png", "https://cdn.myanimelist.net:8443/a.png", "https://user:p@cdn.myanimelist.net/a.png", "notaurl"]) {
      expect((await img(req(`/api/img?u=${encodeURIComponent(u)}`))).status).toBe(400);
    }
    globalThis.fetch = vi.fn(async () => new Response(new Uint8Array([1, 2]), { headers: { "content-type": "image/png" } }));
    expect((await img(req(`/api/img?u=${encodeURIComponent("https://cdn.myanimelist.net/x.png")}`))).status).toBe(200);
    expect(globalThis.fetch.mock.calls[0][1].redirect).toBe("error");
  });
  it("refuses non-images", async () => {
    globalThis.fetch = vi.fn(async () => new Response("<html>", { headers: { "content-type": "text/html" } }));
    expect((await img(req(`/api/img?u=${encodeURIComponent("https://s4.anilist.co/x")}`))).status).toBe(404);
  });
});

describe("/api/tierlist hardening", () => {
  it("rejects cross-site writes and oversize bodies, and isolates accounts", async () => {
    const put = (body, headers = {}, cookie = sess) => tierlist(req("/api/tierlist", { method: "PUT", headers: { cookie, ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }));
    expect((await put({}, { origin: "https://evil.test" })).status).toBe(403);
    expect((await put("x".repeat(7e6))).status).toBe(413);
    expect((await put("{not json")).status).toBe(400);
    const other = C(makeSession({ id: "8", name: "o" }));
    expect((await tierlist(req("/api/tierlist", { headers: { cookie: other } }))).status).toBe(404);
  });
});

// minimal in-memory R2 bucket with ETag preconditions
function fakeBucket() {
  const m = new Map(); let n = 0;
  const obj = (k) => ({ key: k, etag: m.get(k).e, json: async () => JSON.parse(m.get(k).v) });
  return {
    get: async (k) => (m.has(k) ? obj(k) : null),
    put: async (k, v, o = {}) => {
      const c = o.onlyIf;
      if (c?.etagDoesNotMatch === "*" && m.has(k)) return null;
      if (c?.etagMatches !== undefined && m.get(k)?.e !== c.etagMatches) return null;
      m.set(k, { v, e: `r${++n}` }); return obj(k);
    },
    delete: async (k) => { m.delete(k); },
    list: async ({ prefix }) => ({ objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }),
  };
}

describe("Cloudflare Pages adapter + R2 storage", () => {
  it("r2Store honours conditional writes like Blobs", async () => {
    const { r2Store } = await import("../netlify/lib/storage.mjs");
    const s = r2Store(fakeBucket(), "tierlists");
    expect(await s.get("a")).toBeNull();
    expect((await s.setJSON("a", { x: 1 }, { onlyIfNew: true })).modified).toBe(true);
    expect((await s.setJSON("a", { x: 2 }, { onlyIfNew: true })).modified).toBe(false);
    const hit = await s.getWithMetadata("a");
    expect(hit.data).toEqual({ x: 1 });
    expect((await s.setJSON("a", { x: 3 }, { onlyIfMatch: "stale" })).modified).toBe(false);
    expect((await s.setJSON("a", { x: 4 }, { onlyIfMatch: hit.etag })).modified).toBe(true);
    expect((await s.list({ prefix: "" })).blobs.map((b) => b.key)).toEqual(["a"]);
    await s.delete("a"); expect(await s.get("a")).toBeNull();
  });
  it("the Pages function saves and loads a workspace through R2, with settings from env", async () => {
    const { wrap } = await import("../cf/adapter.mjs");
    const { createWorkspace, createList } = await import("../shared/schema.js");
    const bucket = fakeBucket();
    const env = { TIERLISTS: bucket, SESSION_SECRET: "test-secret" };
    const fn = wrap(tierlist, { needsBucket: true });
    const w = createWorkspace(); w.lists.main = createList({ id: "main", now: 1000, createdAt: 0 });
    const put = await fn({ env, request: req("/api/tierlist", { method: "PUT", headers: { cookie: sess, "content-type": "application/json" }, body: JSON.stringify({ baseRev: 0, workspace: w }) }) });
    expect(put.status).toBe(200);
    const got = await fn({ env, request: req("/api/tierlist", { headers: { cookie: sess } }) });
    expect((await got.json()).rev).toBe(1);
    expect([...await bucket.list({ prefix: "tierlists/" }).then((r) => r.objects)].length).toBe(1);
  });
  it("answers 503 instead of crashing when the R2 bucket isn't bound", async () => {
    const { wrap } = await import("../cf/adapter.mjs");
    const r = await wrap(tierlist, { needsBucket: true })({ env: {}, request: req("/api/tierlist") });
    expect(r.status).toBe(503);
  });
});

// ---- Vercel: Upstash-style Redis over HTTP, and the api/ entry points ----
function fakeRedis() {
  const kv = new Map();
  const { createHash } = require_crypto();
  const fetchImpl = async (_u, init) => {
    const [c, ...a] = JSON.parse(init.body); let result;
    if (c === "GET") result = kv.get(a[0]) ?? null;
    else if (c === "SET") { if (a[2] === "NX" && kv.has(a[0])) result = null; else { kv.set(a[0], a[1]); result = "OK"; } }
    else if (c === "DEL") { kv.delete(a[0]); result = 1; }
    else if (c === "EVAL") { const cur = kv.get(a[2]); if (cur && createHash("sha1").update(cur).digest("hex") === a[3]) { kv.set(a[2], a[4]); result = 1; } else result = 0; }
    else if (c === "SCAN") { const pre = a[2].slice(0, -1); result = ["0", [...kv.keys()].filter((k) => k.startsWith(pre))]; }
    return Response.json({ result });
  };
  return { kv, fetchImpl };
}
import { createRequire } from "node:module";
function require_crypto() { return createRequire(import.meta.url)("node:crypto"); }

describe("Vercel (Redis storage + api/ entry points)", () => {
  it("redisStore: conditional writes, list and delete", async () => {
    const { redisStore } = await import("../netlify/lib/storage.mjs");
    const { fetchImpl } = fakeRedis();
    const s = redisStore({ url: "https://r.test", token: "t", fetchImpl }, "tierlists");
    expect((await s.setJSON("a", { x: 1 }, { onlyIfNew: true })).modified).toBe(true);
    expect((await s.setJSON("a", { x: 2 }, { onlyIfNew: true })).modified).toBe(false);
    const hit = await s.getWithMetadata("a");
    expect((await s.setJSON("a", { x: 3 }, { onlyIfMatch: "stale" })).modified).toBe(false);
    expect((await s.setJSON("a", { x: 4 }, { onlyIfMatch: hit.etag })).modified).toBe(true);
    expect(await s.get("a")).toEqual({ x: 4 });
    await s.setJSON("u/1", {}); await s.setJSON("u/2", {});
    expect((await s.list({ prefix: "u/" })).blobs.map((b) => b.key).sort()).toEqual(["u/1", "u/2"]);
    await s.delete("a"); expect(await s.get("a")).toBeNull();
  });
  it("api/*.js entry points run the handlers and save through Redis when its env vars are set", async () => {
    (await import("../netlify/lib/storage.mjs")).useBucket(null); // an earlier test bound a fake R2 bucket
    const { fetchImpl, kv } = fakeRedis();
    process.env.KV_REST_API_URL = "https://r.test"; process.env.KV_REST_API_TOKEN = "t";
    globalThis.fetch = fetchImpl;
    const me = await import("../api/me.js"); const tl = await import("../api/tierlist.js"); const bk = await import("../api/tierlist/backups.js");
    expect((await me.GET(req("/api/me"))).status).toBe(401);
    expect((await tl.GET(req("/api/tierlist", { headers: { cookie: sess } }))).status).toBe(404);
    const { createWorkspace, createList } = await import("../shared/schema.js");
    const w = createWorkspace(); w.lists.main = createList({ id: "main", now: 5, createdAt: 0 });
    const put = await tl.PUT(req("/api/tierlist", { method: "PUT", headers: { cookie: sess, "content-type": "application/json" }, body: JSON.stringify({ baseRev: 0, workspace: w }) }));
    expect(put.status).toBe(200);
    expect([...kv.keys()]).toEqual(["tierlists:mal-7"]);
    expect((await (await tl.GET(req("/api/tierlist", { headers: { cookie: sess } }))).json()).rev).toBe(1);
    expect((await bk.GET(req("/api/tierlist/backups", { headers: { cookie: sess } }))).status).toBe(200);
    delete process.env.KV_REST_API_URL; delete process.env.KV_REST_API_TOKEN;
  });
});

describe("storage not configured", () => {
  it("/api/tierlist explains itself with a 503 instead of a bare 500", async () => {
    const st = await import("../netlify/lib/storage.mjs"); st.useBucket(null);
    vi.resetModules(); vi.doMock("@netlify/blobs", () => ({ getStore: () => { throw Object.assign(new Error("x"), { name: "MissingBlobsEnvironmentError" }); } }));
    const { default: h } = await import("../netlify/functions/tierlist.mjs");
    const r = await h(req("/api/tierlist", { headers: { cookie: sess } }));
    expect(r.status).toBe(503); expect((await r.json()).error).toMatch(/isn't set up/);
    vi.doUnmock("@netlify/blobs");
  });
});

// ---- Supabase (PostgREST) ----
function fakeSupabase() {
  const rows = new Map(); // "name|key" -> {name,key,value,etag}
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(url); const p = u.searchParams; const m = init.method || "GET"; const body = init.body ? JSON.parse(init.body) : null;
    const eq = (k) => p.get(k)?.replace(/^eq\./, "");
    const id = `${eq("name")}|${eq("key")}`;
    const json = (d, s = 200) => new Response(d === null ? null : JSON.stringify(d), { status: s });
    if (init.headers.apikey !== "svc" || init.headers.Authorization !== "Bearer svc") return json({}, 401);
    if (m === "GET") {
      if (p.get("key")?.startsWith("like.")) { const pre = decodeURIComponent(p.get("key").slice(5, -1)); return json([...rows.values()].filter((r) => r.name === eq("name") && r.key.startsWith(pre)).map((r) => ({ key: r.key }))); }
      return json(rows.has(id) ? [rows.get(id)] : []);
    }
    if (m === "POST") {
      const k = `${body.name}|${body.key}`;
      if (p.get("on_conflict")) { rows.set(k, body); return json(null, 201); }
      if (rows.has(k)) return json({ code: "23505" }, 409);
      rows.set(k, body); return json(null, 201);
    }
    if (m === "PATCH") { const r = rows.get(id); if (!r || (p.get("etag") && r.etag !== eq("etag"))) return json([]); Object.assign(r, body); return json([r]); }
    if (m === "DELETE") { rows.delete(id); return json(null, 204); }
  };
  return { rows, fetchImpl };
}

describe("Supabase storage", () => {
  it("supabaseStore: service-role auth, conditional writes, list, delete", async () => {
    const { supabaseStore } = await import("../netlify/lib/storage.mjs");
    const { fetchImpl } = fakeSupabase();
    const s = supabaseStore({ url: "https://p.supabase.co", key: "svc", fetchImpl }, "tierlists");
    expect(await s.get("a")).toBeNull();
    expect((await s.setJSON("a", { x: 1 }, { onlyIfNew: true })).modified).toBe(true);
    expect((await s.setJSON("a", { x: 2 }, { onlyIfNew: true })).modified).toBe(false);
    const hit = await s.getWithMetadata("a");
    expect(hit.data).toEqual({ x: 1 });
    expect((await s.setJSON("a", { x: 3 }, { onlyIfMatch: "stale" })).modified).toBe(false);
    expect((await s.setJSON("a", { x: 4 }, { onlyIfMatch: hit.etag })).modified).toBe(true);
    expect(await s.get("a")).toEqual({ x: 4 });
    await s.setJSON("u/1", {}); await s.setJSON("u/2", {});
    expect((await s.list({ prefix: "u/" })).blobs.map((b) => b.key).sort()).toEqual(["u/1", "u/2"]);
    await s.delete("a"); expect(await s.get("a")).toBeNull();
  });
  it("the tierlist function saves and loads through Supabase when SUPABASE_* are set", async () => {
    (await import("../netlify/lib/storage.mjs")).useBucket(null);
    const { rows, fetchImpl } = fakeSupabase();
    process.env.SUPABASE_URL = "https://p.supabase.co"; process.env.SUPABASE_SERVICE_ROLE_KEY = "svc";
    globalThis.fetch = fetchImpl;
    const { createWorkspace, createList } = await import("../shared/schema.js");
    const w = createWorkspace(); w.lists.main = createList({ id: "main", now: 5, createdAt: 0 });
    const put = (rev) => tierlist(req("/api/tierlist", { method: "PUT", headers: { cookie: sess, "content-type": "application/json" }, body: JSON.stringify({ baseRev: rev, workspace: w }) }));
    expect((await put(0)).status).toBe(200);
    expect((await put(0)).status).toBe(409); // stale revision is refused
    expect((await (await tierlist(req("/api/tierlist", { headers: { cookie: sess } }))).json()).rev).toBe(1);
    expect([...rows.keys()]).toEqual(["tierlists|mal-7"]);
    delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });
});
