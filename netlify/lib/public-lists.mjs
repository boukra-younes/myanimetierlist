// Reading published lists from storage. Only allow-listed fields ever leave these helpers, never account ids.
import { getStore } from "@netlify/blobs";
import { accountKey, workspaceOf } from "./data.mjs";
import { publicView } from "../../shared/public.js";

export const blobs = (name) => getStore({ name, consistency: "strong" });
export const MAX_SCAN = 1000;

export async function ownerData(ownerId) {
  const doc = await blobs("tierlists").get(accountKey(ownerId), { type: "json" });
  let ws = null;
  try { ws = doc ? workspaceOf(doc) : null; } catch { /* unreadable: treat as nothing published */ }
  const shares = (await blobs("shares").get(`u/${ownerId}`, { type: "json" }))?.lists || {};
  return { ws, shares };
}

/** The list behind a public id if it is still published, else null. */
export async function resolvePublic(publicId, cache = new Map()) {
  const ref = await blobs("shares").get(`p/${publicId}`, { type: "json" });
  if (!ref) return null;
  if (!cache.has(ref.ownerId)) cache.set(ref.ownerId, ownerData(ref.ownerId));
  const { ws, shares } = await cache.get(ref.ownerId);
  const share = shares[ref.listId];
  if (!share?.enabled || share.id !== publicId || !ws || !Object.hasOwn(ws.lists, ref.listId)) return null;
  return { ref, share, list: ws.lists[ref.listId] };
}

/** { publicId: { total, recent } } */
export async function favoriteCounts(now = Date.now()) {
  const { blobs: keys } = await blobs("favorites").list({ prefix: "by/" });
  const out = {};
  for (const { key } of keys) {
    const [, id, who] = key.split("/");
    const c = (out[id] ||= { total: 0, recent: 0 });
    c.total++;
    if (now - Number(who.split("~")[1]) < 30 * 864e5) c.recent++;
  }
  return out;
}

export function listCard({ ref, share, list }, counts) {
  const view = publicView(list, ref.ownerName, share);
  const cards = view.tiers.flatMap((t) => t.items);
  return {
    id: share.id,
    title: view.title,
    description: view.description,
    creator: view.creator,
    publishedAt: share.publishedAt || 0,
    updatedAt: list.updatedAt,
    ranked: cards.length,
    preview: cards.map((c) => c.img).filter(Boolean).slice(0, 4),
    favorites: counts[share.id]?.total || 0,
    recentFavorites: counts[share.id]?.recent || 0,
  };
}

/** Every list its owner chose to show in the community. Reads storage live, so unpublishing takes effect at once. */
export async function communityLists() {
  const { blobs: keys } = await blobs("shares").list({ prefix: "p/" });
  const cache = new Map();
  const found = await Promise.all(keys.slice(0, MAX_SCAN).map(({ key }) => resolvePublic(key.slice(2), cache)));
  return found.filter((x) => x?.share.listed);
}
