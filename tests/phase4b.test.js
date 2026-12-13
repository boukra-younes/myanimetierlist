import { describe, expect, it, vi } from "vitest";
import { createCatalog } from "../src/lib/catalog.js";
import { createCache } from "../src/lib/cache.js";
import { fromAniList, releaseOf, seasonOf, shiftSeason, startText } from "../src/lib/media.js";
import { recommend } from "../src/lib/recommend.js";
import { toListItem } from "../src/lib/add.js";
import { activeList, initStore, storeReducer } from "../src/lib/store.js";
import { createWorkspace } from "../shared/schema.js";

const raw = (idMal, extra = {}) => ({ id: idMal + 1000, idMal, type: "ANIME", title: { romaji: `R${idMal}`, english: `T${idMal}` }, coverImage: { large: "https://s4.anilist.co/x.jpg" }, seasonYear: 2025, season: "FALL", format: "TV", status: "FINISHED", episodes: 12, genres: [], tags: [], averageScore: 70, popularity: 5, isAdult: false, ...extra });
const media = (id, extra) => fromAniList(raw(id, extra));
const run = (s, ...a) => a.reduce((x, act) => storeReducer(x, act), s);
const add = (s, m) => run(s, { type: "board", action: { type: "import", list: [toListItem(m)] } });

describe("release status", () => {
  it("uses AniList's own status and labels nothing when it is unknown", () => {
    expect(releaseOf({ status: "RELEASING" })).toEqual({ kind: "airing", label: "Airing now" });
    expect(releaseOf({ status: "NOT_YET_RELEASED" }).kind).toBe("upcoming");
    expect(releaseOf({ status: "FINISHED" }).kind).toBe("finished");
    expect(releaseOf({ status: "HIATUS" }).kind).toBe("other");
    expect(releaseOf({ season: "FALL", year: 1990 })).toEqual({ kind: null, label: "" }); // a season alone says nothing about status
    expect(releaseOf(null).kind).toBeNull();
    expect(media(1, { status: null }).status).toBeNull();
  });

  it("writes only the start date parts that are known", () => {
    expect(startText(null)).toBe("");
    expect(startText({ year: 2026 })).toBe("2026");
    expect(startText({ year: 2026, month: 4, day: null })).toBe("Apr 2026");
    expect(startText({ year: 2026, month: 4, day: 6 })).toBe("Apr 6, 2026");
    expect(media(1, { startDate: { year: 2026, month: 4, day: 6 } }).startDate).toEqual({ year: 2026, month: 4, day: 6 });
    expect(media(1, { startDate: { year: null } }).startDate).toBeUndefined();
  });
});

describe("season navigation", () => {
  it("moves back and forward across year boundaries", () => {
    const now = seasonOf(new Date(2026, 0, 15));
    expect(now).toEqual({ season: "WINTER", year: 2026 });
    expect(shiftSeason(now, -1)).toEqual({ season: "FALL", year: 2025 });
    expect(shiftSeason(now, -5)).toEqual({ season: "FALL", year: 2024 });
    expect(shiftSeason(now, 4)).toEqual({ season: "WINTER", year: 2027 });
    expect(shiftSeason(shiftSeason(now, 7), -7)).toEqual(now);
  });
});

describe("catalog with bad ids", () => {
  const make = () => {
    const client = { query: vi.fn(async () => ({ Page: { media: [] } })) };
    const fetchImpl = vi.fn(async () => new Response("{}", { headers: { "content-type": "application/json" } }));
    return { client, fetchImpl, catalog: createCatalog({ client, fetchImpl, cache: createCache() }) };
  };

  it("never sends a request for ids that cannot exist", async () => {
    const { client, fetchImpl, catalog } = make();
    for (const bad of ["abc", "-4", "0", "1.5", "99999999999", "", null, undefined, "1;drop"]) {
      expect((await catalog.mal(bad)).value).toBeNull();
      expect((await catalog.details({ malId: bad })).value).toBeNull();
    }
    expect(client.query).not.toHaveBeenCalled();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("treats a show AniList doesn't know as 'no details' and caches that answer", async () => {
    const { client, catalog } = make();
    expect((await catalog.details({ malId: 5 })).value).toBeNull();
    expect((await catalog.details({ malId: 5 })).value).toBeNull();
    expect(client.query).toHaveBeenCalledTimes(1);
  });

  it("falls back to the AniList id when the MAL id is invalid", async () => {
    const { client, catalog } = make();
    await catalog.details({ malId: "x", alId: 77 });
    expect(client.query.mock.calls[0][1]).toEqual({ id: 77 });
  });
});

describe("adding discovered anime", () => {
  it("lands in Unranked, never in a tier, and doesn't duplicate", () => {
    let s = add(initStore(createWorkspace()), media(5, { genres: ["Drama"] }));
    s = add(s, media(5, { genres: ["Drama"] }));
    const l = activeList(s);
    expect(l.pool).toEqual(["5"]);
    expect(l.tiers.every((t) => t.items.length === 0)).toBe(true);
    expect(Object.keys(l.items)).toEqual(["5"]);
  });

  it("adding to one list leaves the others alone, and each list can hold the same show", () => {
    let s = run(initStore(createWorkspace()), { type: "createList", title: "Second", now: 5 });
    const second = s.activeId;
    s = add(s, media(7));
    s = run(s, { type: "switchList", id: Object.keys(s.ws.lists).find((id) => id !== second) });
    expect(Object.keys(activeList(s).items)).toEqual([]);
    s = add(s, media(7));
    expect(Object.keys(activeList(s).items)).toEqual(["7"]);
    expect(Object.keys(s.ws.lists[second].items)).toEqual(["7"]);
  });

  it("removing an added show clears it, keeps other rankings, and can be undone", () => {
    let s = add(add(initStore(createWorkspace()), media(1)), media(2));
    const tierId = activeList(s).tiers[0].id;
    s = run(s, { type: "board", action: { type: "move", id: "1", to: tierId } });
    s = run(s, { type: "board", action: { type: "remove", ids: ["2"] } });
    const l = activeList(s);
    expect(Object.keys(l.items)).toEqual(["1"]);
    expect(l.tiers[0].items).toEqual(["1"]); // existing ranking untouched
    expect(l.pool).toEqual([]);
    s = run(s, { type: "undo" });
    expect(activeList(s).pool).toEqual(["2"]);
  });

  it("adding refreshes metadata of a show already there without touching its ranking", () => {
    let s = add(initStore(createWorkspace()), media(3));
    const tierId = activeList(s).tiers[1].id;
    s = run(s, { type: "board", action: { type: "move", id: "3", to: tierId } });
    s = run(s, { type: "board", action: { type: "covers", covers: { 3: { genres: ["Action"], format: "MOVIE", studios: ["Bones"], year: 2001 } } } });
    expect(activeList(s).items["3"]).toMatchObject({ genres: ["Action"], format: "MOVIE", studios: ["Bones"], year: 2001 });
    expect(activeList(s).tiers[1].items).toEqual(["3"]);
  });
});

describe("recommendation exclusions", () => {
  it("never suggests what's in the list or marked not interested", () => {
    const m = (id, g = ["Action"]) => media(id, { genres: g, relations: undefined });
    const l = (() => { let s = add(initStore(createWorkspace()), m(1)); return activeList(s); })();
    const found = [m(1), m(2), m(3), m(4)];
    const out = recommend({ list: l, seeds: new Map([[1, m(1)]]), discovered: found, dismissed: { 3: 1 }, malById: new Map() });
    const ids = out.map((r) => r.media.malId);
    expect(ids).not.toContain(1);
    expect(ids).not.toContain(3);
    expect(out.every((r) => r.reasons.length > 0)).toBe(true);
  });
});
