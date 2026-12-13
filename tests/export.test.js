import { afterEach, describe, expect, it, vi } from "vitest";
import { layoutImage, wrapText } from "../src/lib/exportImage.js";
import img from "../netlify/functions/img.mjs";
import { exportList, exportWorkspace, parseImport, createWorkspace, SchemaError } from "../shared/schema.js";
import { listWith } from "./helpers.js";

afterEach(() => vi.unstubAllGlobals());

describe("image layout", () => {
  const many = (n) => listWith(Array.from({ length: n }, (_, i) => i + 1));

  it("keeps every card inside the picture, for both layouts", () => {
    for (const layout of ["compact", "spacious"]) {
      const l = layoutImage(many(300), { layout, unranked: true });
      const cards = l.rows.flatMap((r) => r.cards);
      expect(cards).toHaveLength(300);
      expect(Math.max(...cards.map((c) => c.x + l.cardW))).toBeLessThanOrEqual(l.width);
      expect(Math.max(...cards.map((c) => c.y + l.cardH))).toBeLessThanOrEqual(l.height);
    }
  });

  it("leaves unranked shows out unless asked, and stays within canvas limits when huge", () => {
    expect(layoutImage(many(10)).total).toBe(0);
    const l = layoutImage(many(5000), { layout: "spacious", unranked: true });
    expect(l.width * l.scale).toBeLessThanOrEqual(8192);
    expect(l.height * l.scale).toBeLessThanOrEqual(8192);
    expect(l.width * l.height * l.scale ** 2).toBeLessThanOrEqual(16_000_001);
  });

  it("wraps and truncates long titles", () => {
    const lines = wrapText((t) => t.length, "one two three four five six", 9, 2);
    expect(lines).toEqual(["one two", "three…"]);
    expect(wrapText((t) => t.length, "abcdefghij", 4, 5)).toEqual(["abcd", "efgh", "ij"]);
  });
});

describe("/api/img", () => {
  const get = (u) => img(new Request(`https://site.test/api/img?u=${encodeURIComponent(u)}`));

  it("refuses anything but the artwork hosts over https", async () => {
    vi.stubGlobal("fetch", vi.fn());
    for (const u of ["http://cdn.myanimelist.net/a.jpg", "https://evil.test/a.jpg", "https://cdn.myanimelist.net.evil.test/a", "https://u:p@s4.anilist.co/a", "https://s4.anilist.co:8443/a", "file:///etc/passwd", ""]) {
      expect((await get(u)).status).toBe(400);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("relays images only", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("abc", { headers: { "content-type": "image/jpeg" } })));
    expect((await get("https://s4.anilist.co/a.jpg")).status).toBe(200);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<svg/>", { headers: { "content-type": "image/svg+xml" } })));
    expect((await get("https://s4.anilist.co/a.svg")).status).toBe(404);
  });
});

describe("JSON export / import", () => {
  it("round-trips one list and all lists", () => {
    const l = listWith([1, 2], { title: "Mine" });
    expect(parseImport(JSON.stringify(exportList(l))).lists[0]).toMatchObject({ title: "Mine", pool: ["1", "2"] });
    const ws = createWorkspace();
    ws.lists[l.id] = l;
    expect(parseImport(JSON.stringify(exportWorkspace(ws))).lists).toHaveLength(2);
  });

  it("rejects newer versions, other apps and junk", () => {
    const file = exportList(listWith([1]));
    for (const bad of [{ ...file, schemaVersion: 3 }, { ...file, app: "other" }, { ...file, schemaVersion: "2" }, { hello: 1 }]) {
      expect(() => parseImport(JSON.stringify(bad))).toThrow(SchemaError);
    }
    expect(() => parseImport("{")).toThrow(SchemaError);
  });
});
