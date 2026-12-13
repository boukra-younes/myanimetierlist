import { afterEach, describe, expect, it, vi } from "vitest";
import { createCache } from "../src/lib/cache.js";
import { createClient } from "../src/lib/anilist.js";
import { createCatalog } from "../src/lib/catalog.js";
import { combine, fromAniList, plainText, seasonOf, shiftSeason, themesOf } from "../src/lib/media.js";
import { affinities, pickSeeds, recommend, tasteProfile } from "../src/lib/recommend.js";
import { toListItem, toWatchEntry } from "../src/lib/add.js";
import { activeList, initStore, storeReducer } from "../src/lib/store.js";
import { createList, createWorkspace, exportWorkspace, mergeWorkspaces, parseImport, sanitizeWorkspace, workspaceSignature } from "../shared/schema.js";
import animeFn from "../netlify/functions/anime.mjs";
import { board } from "./helpers.js";

// Every show in these tests is invented test data; nothing here reaches a real API.
const raw = (idMal, extra = {}) => ({
  id: idMal + 1000, idMal, type: "ANIME", title: { romaji: `Romaji ${idMal}`, english: `Title ${idMal}` }, coverImage: { large: "https://s4.anilist.co/x.jpg" },
  seasonYear: 2020, season: "FALL", format: "TV", status: "FINISHED", episodes: 12, genres: [], tags: [], averageScore: 75, popularity: 1000, isAdult: false, ...extra,
});
const edge = (relationType, node) => ({ relationType, node });
const media = (id, extra) => fromAniList(raw(id, extra));
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const clockedClient = (fetchImpl, opts = {}) => {
  let t = 1_000_000;
  const slept = [];
  const client = createClient({ fetchImpl, now: () => t, sleep: async (ms) => { slept.push(ms); t += ms; }, ...opts });
  return { client, slept, time: () => t };
};

describe("metadata cache", () => {
  it("serves fresh copies, reloads expired ones, and shares overlapping requests", async () => {
    let t = 0;
    const cache = createCache({ now: () => t });
    const loader = vi.fn(async () => "v");
    const [a, b] = await Promise.all([cache.load("k", 100, loader), cache.load("k", 100, loader)]);
    await cache.load("k", 100, loader);
    expect([a.value, b.value, loader.mock.calls.length]).toEqual(["v", "v", 1]);
    t = 101;
    await cache.load("k", 100, loader);
    expect(loader).toHaveBeenCalledTimes(2);
    await cache.load("k", 100, loader, { force: true });
    expect(loader).toHaveBeenCalledTimes(3);
  });

  it("falls back to an expired copy when reloading fails, and never caches errors", async () => {
    let t = 0;
    const cache = createCache({ now: () => t });
    const boom = async () => { throw new Error("down"); };
    await expect(cache.load("k", 10, boom)).rejects.toThrow("down");
    await cache.load("k", 10, async () => 1);
    t = 50;
    expect(await cache.load("k", 10, boom)).toMatchObject({ value: 1, stale: true });
  });

  it("uses persistent storage across instances and survives a broken one", async () => {
    const disk = new Map();
    const backend = { get: async (k) => disk.get(k), set: async (e) => { disk.set(e.key, e); } };
    await createCache({ backend }).load("k", 1e6, async () => "saved");
    expect((await createCache({ backend }).load("k", 1e6, async () => "again")).value).toBe("saved");
    const broken = { get: async () => { throw new Error("no"); }, set: async () => { throw new Error("no"); } };
    expect((await createCache({ backend: broken }).load("k", 1e6, async () => "ok")).value).toBe("ok");
  });
});

describe("AniList client", () => {
  it("spaces requests and never sends more than the limit in a minute", async () => {
    const times = [];
    const ref = {};
    const c = clockedClient(async () => { times.push(ref.time()); return json({ data: {} }); });
    ref.time = c.time;
    await Promise.all(Array.from({ length: 65 }, () => c.client.query("q")));
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(700);
    for (let i = 30; i < times.length; i++) expect(times[i] - times[i - 30]).toBeGreaterThanOrEqual(60_000);
  });

  it("waits for Retry-After on 429 and tells the caller", async () => {
    const replies = [json({}, 429, { "Retry-After": "30" }), json({ data: { ok: 1 } })];
    const { client, slept } = clockedClient(async () => replies.shift());
    const waits = [];
    expect(await client.query("q", {}, { onWait: (s) => waits.push(s) })).toEqual({ ok: 1 });
    expect(waits[0]).toBe(30);
    expect(slept).toContain(30_000);
  });

  it("gives up with a clear message on long limits, network failures, server errors and bad replies", async () => {
    const run = (f) => clockedClient(f).client.query("q");
    await expect(run(async () => json({}, 429, { "Retry-After": "600" }))).rejects.toThrow("rate limiting");
    await expect(run(async () => { throw new TypeError("offline"); })).rejects.toThrow("Couldn't reach AniList");
    await expect(run(async () => json({}, 500))).rejects.toThrow("HTTP 500");
    await expect(run(async () => new Response("<html>", { status: 200 }))).rejects.toThrow("AniList returned an error");
    await expect(run(async () => json({ errors: [{ message: "bad query" }] }, 400))).rejects.toThrow("bad query");
  });

  it("keeps working after a failed request", async () => {
    const replies = [json({ errors: [{ message: "x" }] }, 400), json({ data: { ok: 1 } })];
    const { client } = clockedClient(async () => replies.shift());
    await expect(client.query("a")).rejects.toThrow();
    expect(await client.query("b")).toEqual({ ok: 1 });
  });
});

describe("catalog", () => {
  const aniList = (handler) => ({ query: vi.fn(async (q, v) => handler(v, q)) });
  const malBody = { malId: 1, title: "MAL title", score: 8.4, genres: ["Action"], relations: [] };

  it("loads details from both sources once, then from cache", async () => {
    const client = aniList(() => ({ Page: { media: [raw(1)] } }));
    const fetchImpl = vi.fn(async () => json(malBody));
    const catalog = createCatalog({ client, cache: createCache(), fetchImpl });
    const first = await catalog.anime({ malId: 1 });
    await catalog.anime({ malId: 1 });
    expect(first.mal.score).toBe(8.4);
    expect(first.al.title).toBe("Title 1");
    expect([client.query.mock.calls.length, fetchImpl.mock.calls.length]).toEqual([1, 1]);
  });

  it("shows one source when the other fails", async () => {
    const down = aniList(() => { throw new Error("AniList is down"); });
    const a = await createCatalog({ client: down, cache: createCache(), fetchImpl: async () => json(malBody) }).anime({ malId: 1 });
    expect([a.al, a.mal.title, a.errors]).toEqual([null, "MAL title", ["AniList is down"]]);
    const ok = aniList(() => ({ Page: { media: [raw(1)] } }));
    const b = await createCatalog({ client: ok, cache: createCache(), fetchImpl: async () => json({ errors: [{ message: "MAL broke" }] }, 502) }).anime({ malId: 1 });
    expect([b.al.title, b.mal, b.errors]).toEqual(["Title 1", null, ["MAL broke"]]);
  });

  it("stops asking for MAL details when the site can't provide them", async () => {
    for (const reply of [() => json({ errors: [] }, 501), () => new Response("<!doctype html>", { headers: { "content-type": "text/html" } })]) {
      const fetchImpl = vi.fn(async () => reply());
      const catalog = createCatalog({ client: aniList(() => ({ Page: { media: [] } })), cache: createCache(), fetchImpl });
      const r = await catalog.anime({ malId: 1 });
      expect([r.mal, r.errors.length]).toEqual([null, 0]);
      expect(r.note).toBeTruthy();
      await catalog.mal(2);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    }
  });

  it("batches seed lookups, requests only unknown shows, and shrinks a batch AniList calls too complex", async () => {
    const client = aniList(({ ids }) => {
      if (ids.length > 10) throw new Error("Query complexity too high");
      return { Page: { media: ids.filter((i) => i !== 3).map((i) => raw(i)) } };
    });
    const catalog = createCatalog({ client, cache: createCache() });
    const ids = Array.from({ length: 25 }, (_, i) => i + 1);
    const r = await catalog.seeds(ids);
    expect([r.byId.size, r.failed]).toEqual([24, 0]);
    const calls = client.query.mock.calls.length;
    await catalog.seeds(ids); // including the one AniList doesn't know
    expect(client.query.mock.calls.length).toBe(calls);
    await catalog.seeds([...ids, 99]);
    expect(client.query.mock.calls.at(-1)[1].ids).toEqual([99]);
  });

  it("doesn't request the same shows twice when lookups overlap", async () => {
    const client = aniList(({ ids }) => ({ Page: { media: ids.map((i) => raw(i)) } }));
    const catalog = createCatalog({ client, cache: createCache() });
    const [a, b] = await Promise.all([catalog.seeds([1, 2]), catalog.seeds([1, 2])]);
    expect([a.byId.size, b.byId.size, client.query.mock.calls.length]).toEqual([2, 2, 1]);
  });

  it("reports how many shows couldn't be looked up", async () => {
    const r = await createCatalog({ client: aniList(() => { throw new Error("nope"); }), cache: createCache() }).seeds([1, 2]);
    expect([r.failed, r.error.message]).toEqual([2, "nope"]);
  });

  it("caches each season page and can be forced to refresh", async () => {
    const client = aniList(() => ({ Page: { pageInfo: { hasNextPage: true }, media: [raw(1)] } }));
    const catalog = createCatalog({ client, cache: createCache() });
    const when = { season: "FALL", year: 2026 };
    await catalog.season(when);
    const again = await catalog.season(when);
    await catalog.season(when, 2);
    await catalog.season(when, 1, { force: true });
    expect([again.value.hasNext, client.query.mock.calls.length]).toEqual([true, 3]);
  });
});

describe("reading metadata", () => {
  it("turns descriptions into plain text", () => {
    expect(plainText("A &amp; B<br><br>\n<i>C</i> &#39;d&#x27; <img src=x onerror=alert(1)>")).toBe("A & B\n\nC 'd'");
    expect(plainText(null)).toBe("");
  });

  it("keeps only safe, strong themes", () => {
    const tag = (name, rank, extra) => ({ name, rank, category: "Theme-Other", ...extra });
    expect(themesOf([tag("Weak", 10), tag("Spoiler", 90, { isMediaSpoiler: true }), tag("Adult", 90, { isAdult: true }),
      tag("Male Lead", 95, { category: "Cast-Main Cast" }), tag("B", 70), tag("A", 80)])).toEqual(["A", "B"]);
  });

  it("leaves unknown values empty instead of guessing", () => {
    const m = fromAniList({ id: 5, idMal: null, type: "ANIME", title: { romaji: "R" } });
    expect([m.malId, m.year, m.season, m.episodes, m.alScore, m.cover, m.genres, m.relations]).toEqual([null, null, null, null, null, null, [], []]);
    const c = combine({ al: null, mal: null, local: { id: "7", title: "Local", score: 8 } });
    expect([c.malId, c.title, c.synopsis, c.malScore, c.alScore, c.year, c.episodes, c.studios]).toEqual([7, "Local", null, null, null, null, null, []]);
  });

  it("never presents the AniList average as a MAL score", () => {
    expect(combine({ al: media(1), mal: null }).malScore).toBeNull();
    expect(combine({ al: media(1), mal: null }).alScore).toBe(75);
  });

  it("merges relations and alternative titles from both sources", () => {
    const al = media(1, { relations: { edges: [edge("SEQUEL", raw(2)), edge("SIDE_STORY", raw(3)), edge("ADAPTATION", raw(4, { type: "MANGA" }))] } });
    const c = combine({ al, mal: { malId: 1, title: "Title 1", altTitles: ["Romaji 1", "別名"], relations: [{ malId: 2, title: "Two", relation: "sequel" }, { malId: 9, title: "Nine", relation: "prequel" }] } });
    expect(c.relations.map((r) => [r.malId, r.relation])).toEqual([[2, "SEQUEL"], [9, "PREQUEL"], [3, "SIDE_STORY"]]);
    expect(c.altTitles).toEqual(["Romaji 1", "別名"]);
  });

  it("works out seasons", () => {
    expect(seasonOf(new Date(2026, 11, 13))).toEqual({ season: "FALL", year: 2026 });
    expect(shiftSeason({ season: "FALL", year: 2026 }, 1)).toEqual({ season: "WINTER", year: 2027 });
    expect(shiftSeason({ season: "WINTER", year: 2027 }, -1)).toEqual({ season: "FALL", year: 2026 });
  });
});

describe("recommendations", () => {
  const list = () => {
    const b = board([1, 2, 3]); // scores 10, 9, 8
    b.tiers[0].items = ["1"];
    b.tiers[2].items = ["3"];
    b.pool = ["2"];
    b.items[3].score = 2; // ranked low and scored low
    return createList({ id: "main", now: 1, board: b });
  };
  const tags = [{ name: "Time Travel", rank: 90, category: "Theme-Other" }];
  const seeds = () => new Map([
    [1, media(1, {
      genres: ["Drama", "Mystery"], tags,
      relations: { edges: [edge("SEQUEL", raw(10)), edge("SEQUEL", raw(11, { status: "NOT_YET_RELEASED" }))] },
      recommendations: { nodes: [{ rating: 400, mediaRecommendation: raw(20, { genres: ["Drama"] }) }, { rating: 50, mediaRecommendation: raw(2) }] },
    })],
    [3, media(3, { genres: ["Sports"], relations: { edges: [edge("SEQUEL", raw(30))] } })],
  ]);
  const discovered = () => [
    media(40, { genres: ["Drama", "Mystery"], tags }),
    media(41, { genres: ["Drama", "Mystery"], relations: { edges: [edge("PREQUEL", raw(999))] } }),
    media(42, { genres: ["Sports"] }),
    media(43, { genres: ["Drama", "Mystery"], isAdult: true }),
  ];
  const run = (extra = {}) => recommend({ list: list(), seeds: seeds(), discovered: discovered(), ...extra });
  const ids = (rows) => rows.map((r) => r.media.malId);

  it("weighs tiers, scores and completion", () => {
    const a = affinities(list());
    expect(a.get("1").value).toBeGreaterThan(a.get("2").value);
    expect(a.get("3").value).toBeLessThan(0);
    expect(pickSeeds(list())).toEqual([1, 2]);
    expect(pickSeeds(createList({ board: board([]) }))).toEqual([]);
  });

  it("builds favourite genres and themes from liked shows only", () => {
    const p = tasteProfile(list(), seeds());
    expect(p.genres.map((g) => g.name)).toEqual(["Drama", "Mystery"]);
    expect(p.themes.map((t) => t.name)).toEqual(["Time Travel"]);
  });

  it("suggests sequels, community picks and genre matches, and nothing unsuitable", () => {
    const got = ids(run());
    expect(got.sort()).toEqual([10, 20, 40]);
    // excluded: in the list (2), unaired (11), from a disliked show (30), missing prequel (41), disliked genre (42), adult (43)
  });

  it("explains every pick", () => {
    const rows = run();
    expect(rows.every((r) => r.reasons.length > 0)).toBe(true);
    const by = Object.fromEntries(rows.map((r) => [r.media.malId, r.reasons.join(" | ")]));
    expect(by[10]).toContain("Sequel to Show 1 (in your S tier)");
    expect(by[20]).toContain("AniList users recommend it to fans of Show 1");
    expect(by[40]).toContain("Your favourite genres: Drama, Mystery");
    expect(by[40]).toContain("Themes you rank highly: Time Travel");
    expect(by[40]).toContain("AniList average 75%");
  });

  it("leaves out dismissed shows and uses MAL scores to reorder", () => {
    expect(ids(run({ dismissed: { 10: 5 } }))).not.toContain(10);
    const boosted = run({ malById: new Map([[20, { score: 9.9 }], [40, { score: 5 }]]) });
    expect(ids(boosted).indexOf(20)).toBeLessThan(ids(boosted).indexOf(40));
    expect(boosted.find((r) => r.media.malId === 20).reasons).toContain("MAL score 9.90");
  });

  it("keeps room for other finds when there are many sequels", () => {
    const many = seeds();
    many.get(1).relations = Array.from({ length: 20 }, (_, i) => ({ ...media(500 + i), relation: "SEQUEL" }));
    const found = Array.from({ length: 10 }, (_, i) => media(600 + i, { genres: ["Drama", "Mystery"] }));
    const rows = recommend({ list: list(), seeds: many, discovered: found, limit: 10 });
    expect(rows.filter((r) => r.linked)).toHaveLength(6);
    expect(recommend({ list: list(), seeds: many, limit: 10 }).filter((r) => r.linked)).toHaveLength(9); // only one other candidate
  });

  it("copes with no metadata at all", () => {
    expect(recommend({ list: list() })).toEqual([]);
  });
});

describe("adding, watchlist and dismissals", () => {
  const start = () => initStore(createWorkspace());

  it("adds a recommendation to Unranked without inventing a status or score", () => {
    const item = toListItem(media(5, { genres: ["Drama"] }));
    const s = storeReducer(start(), { type: "board", action: { type: "import", list: [item] } });
    expect(activeList(s).pool).toEqual(["5"]);
    expect(activeList(s).items["5"]).toMatchObject({ title: "Title 5", status: "", score: 0, genres: ["Drama"], year: 2020 });
  });

  it("watches, unwatches, dismisses and restores", () => {
    let s = storeReducer(start(), { type: "watch", entry: toWatchEntry(media(5)), now: 10 });
    s = storeReducer(s, { type: "watch", entry: toWatchEntry({ ...media(6), malId: null }), now: 11 });
    expect(Object.keys(s.ws.watchlist)).toEqual(["5", "al1006"]);
    s = storeReducer(s, { type: "unwatch", id: "5", now: 20 });
    s = storeReducer(s, { type: "dismiss", id: 7, now: 30 });
    expect(Object.keys(s.ws.watchlist)).toEqual(["al1006"]);
    expect(s.ws.dismissed).toEqual({ 7: 30 });
    s = storeReducer(s, { type: "restoreDismissed", now: 40 });
    expect(s.ws.dismissed).toEqual({});
  });

  it("saves them with the account and keeps removals removed across devices", () => {
    const now = Date.now();
    let a = storeReducer(start(), { type: "watch", entry: toWatchEntry(media(5)), now });
    a = storeReducer(a, { type: "dismiss", id: 7, now });
    const stale = a.ws; // another device still has both
    expect(sanitizeWorkspace(a.ws, { strict: true }).ws).toMatchObject({ watchlist: { 5: { title: "Title 5" } }, dismissed: { 7: now } });
    let b = storeReducer(a, { type: "unwatch", id: "5", now: now + 1 });
    b = storeReducer(b, { type: "restoreDismissed", now: now + 1 });
    expect(workspaceSignature(b.ws)).not.toBe(workspaceSignature(stale));
    const merged = mergeWorkspaces(stale, b.ws, { now: now + 2 });
    expect([merged.watchlist, merged.dismissed]).toEqual([undefined, undefined]);
    // adding again afterwards wins, even against a device clock that is behind
    const c = storeReducer(b, { type: "watch", entry: toWatchEntry(media(5)), now });
    expect(mergeWorkspaces(b.ws, c.ws, { now: now + 2 }).watchlist["5"]).toBeDefined();
  });

  it("keeps them in JSON backups and merges them on import", () => {
    let s = storeReducer(start(), { type: "watch", entry: toWatchEntry(media(5)) });
    s = storeReducer(s, { type: "dismiss", id: 7 });
    const file = parseImport(JSON.stringify(exportWorkspace(s.ws)));
    const into = storeReducer(start(), { type: "importLists", ...file });
    expect(Object.keys(into.ws.watchlist)).toEqual(["5"]);
    expect(Object.keys(into.ws.dismissed)).toEqual(["7"]);
  });

  it("drops malformed saved entries", () => {
    const ws = { ...createWorkspace(), watchlist: { a: { id: "a", img: "javascript:x", year: 3 }, b: 5 }, dismissed: { "bad id": 1, 4: "x" } };
    const out = sanitizeWorkspace(ws).ws;
    expect(out.watchlist).toEqual({ a: { id: "a", title: "#a", addedAt: 0 } });
    expect(out.dismissed).toBeUndefined();
  });
});

describe("GET /api/anime", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
  const call = (id) => animeFn(new Request(`https://x.test/api/anime?id=${id}`));

  it("validates the id and needs a client id", async () => {
    vi.stubEnv("MAL_CLIENT_ID", "");
    expect((await call("abc")).status).toBe(400);
    expect((await call("1/../2")).status).toBe(400);
    expect((await call("1")).status).toBe(501);
  });

  it("returns only what MAL sent, cached for a day", async () => {
    vi.stubEnv("MAL_CLIENT_ID", "cid");
    vi.stubGlobal("fetch", vi.fn(async () => json({ id: 1, title: "T", mean: 8.1, num_episodes: 0, related_anime: [{ node: { id: 2, title: "Two" }, relation_type: "sequel" }] })));
    const r = await call("1");
    expect(r.headers.get("cache-control")).toContain("max-age=86400");
    expect(await r.json()).toMatchObject({ malId: 1, score: 8.1, episodes: null, year: null, season: null, studios: [], relations: [{ malId: 2, relation: "sequel" }] });
  });

  it("maps MAL failures without caching them", async () => {
    vi.stubEnv("MAL_CLIENT_ID", "cid");
    for (const [upstream, expected] of [[404, 404], [429, 429], [500, 502]]) {
      vi.stubGlobal("fetch", async () => new Response("", { status: upstream }));
      const r = await call("1");
      expect([r.status, r.headers.get("cache-control")]).toEqual([expected, "no-store"]);
    }
    vi.stubGlobal("fetch", async () => { throw new Error("net"); });
    expect((await call("1")).status).toBe(502);
  });
});
