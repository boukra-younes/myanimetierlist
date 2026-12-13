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
