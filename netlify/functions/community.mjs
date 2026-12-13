// Netlify Function: community pages.
//   GET  /api/community?sort=popular|recent|favorites|featured|random&q=&min=&page=
//   GET  /api/community/trending
//   GET  /api/profile?name=X      public profile        GET /api/profile   your own settings (logged in)
//   POST /api/profile             <- { enabled, bio }
//   GET  /api/favorites           your saved lists      POST /api/favorites <- { id, on }
import { readSession } from "../lib/session.mjs";
import { blobs, communityLists, favoriteCounts, listCard, resolvePublic } from "../lib/public-lists.mjs";
import { PUBLIC_ID_RE, publicView } from "../../shared/public.js";

export const PAGE_SIZE = 12;
export const MAX_FAVORITES = 200;
const json = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const fail = (status, error) => json({ error }, status);
const env = (k) => globalThis.Netlify?.env?.get?.(k) || process.env[k] || "";

async function readBody(req, url) {
  const origin = req.headers.get("origin");
  if (origin && origin !== url.origin) return { error: fail(403, "cross-site request refused") };
  if (!(req.headers.get("content-type") || "").includes("application/json")) return { error: fail(415, "expected JSON") };
  const text = await req.text();
  if (text.length > 4096) return { error: fail(413, "request too large") };
  try {
    const body = JSON.parse(text);
    if (body && typeof body === "object" && !Array.isArray(body)) return { body };
  } catch { /* below */ }
  return { error: fail(400, "invalid JSON") };
}

async function discover(url) {
  const sort = url.searchParams.get("sort") || "popular";
  const q = (url.searchParams.get("q") || "").trim().toLowerCase().slice(0, 100);
  const min = Math.max(0, parseInt(url.searchParams.get("min"), 10) || 0);
  const page = Math.max(1, parseInt(url.searchParams.get("page"), 10) || 1);
  const counts = await favoriteCounts();
  let cards = (await communityLists()).map((x) => listCard(x, counts))
    .filter((c) => c.ranked >= min && (!q || `${c.title} ${c.description} ${c.creator || ""}`.toLowerCase().includes(q)));
  const recent = (a, b) => b.publishedAt - a.publishedAt;
  const by = (k) => (a, b) => b[k] - a[k] || recent(a, b);
  if (sort === "featured") { // chosen by the site owner, never computed
    const picks = env("FEATURED_LIST_IDS").split(",").map((s) => s.trim());
    cards = cards.filter((c) => picks.includes(c.id)).sort((a, b) => picks.indexOf(a.id) - picks.indexOf(b.id));
  } else if (sort === "random") {
    for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
    cards = cards.slice(0, PAGE_SIZE);
  } else {
    cards.sort(sort === "recent" ? recent : by(sort === "favorites" ? "favorites" : "recentFavorites"));
  }
  const pages = Math.max(1, Math.ceil(cards.length / PAGE_SIZE));
  const p = Math.min(page, pages);
  return json({ lists: cards.slice((p - 1) * PAGE_SIZE, p * PAGE_SIZE), total: cards.length, page: p, pages });
}

/** Anime placed in the top third of community lists edited in the last 30 days, counted once per person. */
async function trending() {
  const seen = new Map();
  for (const { ref, share, list } of await communityLists()) {
    if (Date.now() - list.updatedAt > 30 * 864e5) continue;
    for (const tier of list.tiers.slice(0, Math.ceil(list.tiers.length / 3))) {
      for (const id of tier.items) {
        const it = list.items[id];
        if (!it) continue;
        const e = seen.get(id) || { id, title: "", img: it.img || "", owners: new Set() };
        if (share.showTitles) e.title ||= it.title;
        e.owners.add(ref.ownerId);
        seen.set(id, e);
      }
    }
  }
  const anime = [...seen.values()].filter((e) => e.owners.size >= 2 && e.title)
    .sort((a, b) => b.owners.size - a.owners.size || a.title.localeCompare(b.title)).slice(0, 12)
    .map(({ owners, ...e }) => ({ ...e, people: owners.size }));
  return json({ anime });
}

async function publicProfile(name) {
  if (!/^[A-Za-z0-9_-]{2,16}$/.test(name)) return fail(404, "Profile not found");
  const store = blobs("profiles");
  const owner = await store.get(`n/${name.toLowerCase()}`, { type: "json" });
  const profile = owner && (await store.get(`u/${owner.id}`, { type: "json" }));
  if (!profile?.enabled) return fail(404, "Profile not found");
  const counts = await favoriteCounts();
  // lists published without the username must not be linked back to it
  const mine = (await communityLists()).filter((x) => x.ref.ownerId === owner.id && x.share.showCreator);
  const lists = mine.map((x) => listCard(x, counts)).sort((a, b) => b.publishedAt - a.publishedAt);
  const anime = new Set(mine.flatMap((x) => publicView(x.list, "", x.share).tiers.flatMap((t) => t.items.map((c) => c.id))));
  return json({
    name: profile.name, avatar: profile.avatar || null, bio: profile.bio, lists,
    stats: { lists: lists.length, anime: anime.size, favorites: lists.reduce((n, l) => n + l.favorites, 0) },
  });
}

async function ownProfile(req, url, session) {
  const store = blobs("profiles");
  const current = await store.get(`u/${session.id}`, { type: "json" });
  if (req.method === "GET") return json({ name: session.name, bio: current?.bio || "", enabled: !!current?.enabled });
  const { body, error } = await readBody(req, url);
  if (error) return error;
  if (typeof body.enabled !== "boolean" || typeof body.bio !== "string" || body.bio.length > 500) return fail(400, "invalid request");
  const profile = { name: session.name, avatar: session.picture || current?.avatar || null, bio: body.bio.trim(), enabled: body.enabled };
  await store.setJSON(`u/${session.id}`, profile);
  await store.setJSON(`n/${session.name.toLowerCase()}`, { id: session.id });
  return json({ name: profile.name, bio: profile.bio, enabled: profile.enabled });
}

async function favorites(req, url, session) {
  const store = blobs("favorites");
  const prefix = `u/${session.id}/`;
  const { blobs: keys } = await store.list({ prefix });
  if (req.method === "GET") {
    const counts = await favoriteCounts();
    const cache = new Map();
    const items = await Promise.all(keys.map(async ({ key }) => {
      const id = key.slice(prefix.length);
      const at = (await store.get(key, { type: "json" }))?.at || 0;
      const found = await resolvePublic(id, cache);
      return { id, at, list: found ? listCard(found, counts) : null }; // nothing about an unpublished list is kept
    }));
    return json({ favorites: items.sort((a, b) => b.at - a.at) });
  }
  const { body, error } = await readBody(req, url);
  if (error) return error;
  if (typeof body.id !== "string" || !PUBLIC_ID_RE.test(body.id) || typeof body.on !== "boolean") return fail(400, "invalid request");
  const mine = `${prefix}${body.id}`;
  const prev = await store.get(mine, { type: "json" });
  if (body.on && !prev) {
    if (keys.length >= MAX_FAVORITES) return fail(409, `You can save up to ${MAX_FAVORITES} lists`);
    if (!(await resolvePublic(body.id))) return fail(404, "This list doesn't exist or is no longer public.");
    const at = Date.now();
    await store.setJSON(mine, { at });
    await store.setJSON(`by/${body.id}/${session.id}~${at}`, {});
  } else if (!body.on && prev) {
    await store.delete(`by/${body.id}/${session.id}~${prev.at}`);
    await store.delete(mine);
  }
  return json({ on: body.on });
}

export default async (req) => {
  const url = new URL(req.url);
  if (req.method !== "GET" && req.method !== "POST") return fail(405, "method not allowed");
  if (url.pathname.startsWith("/api/community")) {
    if (req.method !== "GET") return fail(405, "read only");
    return url.pathname.endsWith("/trending") ? trending() : discover(url);
  }
  const name = url.searchParams.get("name");
  if (url.pathname === "/api/profile" && name !== null && req.method === "GET") return publicProfile(name);
  const session = readSession(req);
  if (!session) return fail(401, "not logged in");
  return url.pathname === "/api/profile" ? ownProfile(req, url, session) : favorites(req, url, session);
};

export const config = { path: ["/api/community", "/api/community/trending", "/api/profile", "/api/favorites"] };
