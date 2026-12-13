// Netlify Function: publishing tier lists.
//   GET  /api/share            -> { shares: { [listId]: share } }     (logged in: your own shares only)
//   POST /api/share            <- { listId, enabled, ...options }     (logged in: publish / update / disable)
//   GET  /api/public?id=XYZ    -> read-only view of one published list (no login)
//
// Blobs layout ("shares" store):
//   u/<userId>  -> { lists: { [listId]: { id, enabled, ...options } } }   the source of truth for what is public
//   p/<publicId> -> { ownerId, ownerName, listId }                        lookup for the public URL
// The public page reads the owner's saved list live, so edits show up and deleting a list unpublishes it.
import { randomBytes } from "node:crypto";
import { getStore } from "@netlify/blobs";
import { readSession } from "../lib/session.mjs";
import { accountKey, workspaceOf } from "../lib/data.mjs";
import { LIMITS } from "../../shared/schema.js";
import { DEFAULT_SHARE_OPTIONS, PUBLIC_ID_RE, SHARE_OPTIONS, publicView } from "../../shared/public.js";

const MAX_BODY = 2048;
const json = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const blobs = (name) => getStore({ name, consistency: "strong" });

async function ownWorkspace(userId) {
  const doc = await blobs("tierlists").get(accountKey(userId), { type: "json" });
  if (!doc) return null;
  try { return workspaceOf(doc); } catch (e) { console.log("unreadable saved data", e.message); return null; }
}

// One answer for never existed / switched off / deleted, so nothing can be learned about private lists.
const gone = () => json({ error: "This list doesn't exist or is no longer public." }, 404);

async function readPublic(url) {
  const id = url.searchParams.get("id") || "";
  if (!PUBLIC_ID_RE.test(id)) return gone();
  const shares = blobs("shares");
  const ref = await shares.get(`p/${id}`, { type: "json" });
  if (!ref) return gone();
  const share = (await shares.get(`u/${ref.ownerId}`, { type: "json" }))?.lists?.[ref.listId];
  if (!share?.enabled || share.id !== id) return gone();
  const ws = await ownWorkspace(ref.ownerId);
  if (!ws || !Object.hasOwn(ws.lists, ref.listId)) return gone();
  const view = publicView(ws.lists[ref.listId], ref.ownerName, share);
  const owner = view.creator && (await blobs("profiles").get(`u/${ref.ownerId}`, { type: "json" }));
  return json(owner?.enabled ? { ...view, hasProfile: true } : view);
}

async function publish(req, url, session) {
  const origin = req.headers.get("origin");
  if (origin && origin !== url.origin) return json({ error: "cross-site request refused" }, 403);
  if (!(req.headers.get("content-type") || "").includes("application/json")) return json({ error: "expected JSON" }, 415);
  const text = await req.text();
  if (text.length > MAX_BODY) return json({ error: "request too large" }, 413);
  let body;
  try { body = JSON.parse(text); } catch { return json({ error: "invalid JSON" }, 400); }

  const allowed = ["listId", "enabled", ...SHARE_OPTIONS];
  const valid = body && typeof body === "object" && !Array.isArray(body) &&
    typeof body.listId === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(body.listId) &&
    typeof body.enabled === "boolean" &&
    Object.keys(body).every((k) => allowed.includes(k)) &&
    SHARE_OPTIONS.every((k) => body[k] === undefined || typeof body[k] === "boolean");
  if (!valid) return json({ error: "invalid request" }, 400);

  // Ownership: the list must be in the caller's own saved workspace. The public id is never taken from the client.
  const ws = await ownWorkspace(session.id);
  if (!ws || !Object.hasOwn(ws.lists, body.listId)) return json({ error: "That list isn't saved in your account." }, 404);

  const shares = blobs("shares");
  const record = (await shares.get(`u/${session.id}`, { type: "json" })) || { lists: {} };
  for (const [listId, s] of Object.entries(record.lists)) {
    if (!Object.hasOwn(ws.lists, listId)) { await shares.delete(`p/${s.id}`); delete record.lists[listId]; }
  }
  const prev = Object.hasOwn(record.lists, body.listId) ? record.lists[body.listId] : null;
  if (!prev && Object.keys(record.lists).length >= LIMITS.lists) return json({ error: "too many shared lists" }, 409);

  const share = { id: prev?.id || randomBytes(16).toString("base64url"), enabled: body.enabled };
  for (const k of SHARE_OPTIONS) share[k] = body[k] ?? prev?.[k] ?? DEFAULT_SHARE_OPTIONS[k];
  if (share.enabled && share.listed) share.publishedAt = prev?.publishedAt || Date.now();
  record.lists[body.listId] = share;
  await shares.setJSON(`p/${share.id}`, { ownerId: session.id, ownerName: session.name, listId: body.listId });
  await shares.setJSON(`u/${session.id}`, record);
  return json({ share });
}

export default async (req) => {
  const url = new URL(req.url);
  if (url.pathname === "/api/public") {
    return req.method === "GET" ? readPublic(url) : json({ error: "read only" }, 405);
  }
  const session = readSession(req);
  if (!session) return json({ error: "not logged in" }, 401);
  if (req.method === "GET") {
    const record = await blobs("shares").get(`u/${session.id}`, { type: "json" });
    return json({ shares: record?.lists || {} });
  }
  if (req.method === "POST") return publish(req, url, session);
  return json({ error: "method not allowed" }, 405);
};

export const config = { path: ["/api/share", "/api/public"] };
