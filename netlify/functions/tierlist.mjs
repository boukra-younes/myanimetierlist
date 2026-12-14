// Netlify Function: loads and saves the logged-in person's tier lists (Netlify Blobs).
//   GET  /api/tierlist               -> { rev, workspace }            (404 when nothing is saved)
//   PUT  /api/tierlist               <- { baseRev, workspace }        (409 + current copy when baseRev is stale)
//   GET  /api/tierlist/backups       -> { backups: [{ id, at, lists, items }] }
//   GET  /api/tierlist/backups?id=N  -> { workspace }
//   POST /api/tierlist/backups       -> { ok }   ("Back up now": snapshots what the account holds)
// Saves are conditional (ETag), so two devices saving at once can never silently overwrite each other.
// Data saved by the earlier single-list version is migrated on read and snapshotted before the first overwrite.
import { getStore } from "../lib/storage.mjs";
import { readSession, sameSite } from "../lib/session.mjs";
import { LIMITS, SchemaError, itemCount, sanitizeWorkspace } from "../../shared/schema.js";
import { accountKey, revOf, workspaceOf } from "../lib/data.mjs";

const noStore = { "Cache-Control": "no-store" };
const json = (body, status = 200) => Response.json(body, { status, headers: noStore });

const SNAPSHOT_EVERY_MS = 30 * 60 * 1000;
const SNAPSHOTS_KEPT = 10;

const totals = (ws) => ({ lists: Object.keys(ws.lists).length, items: Object.values(ws.lists).reduce((n, l) => n + itemCount(l), 0) });

async function handleBackups(req, store, userId) {
  const prefix = `${userId}/`;
  const { blobs } = await store.list({ prefix });
  const parsed = blobs
    .map(({ key }) => { const [ts, lists, items] = key.slice(prefix.length).split("_"); return { key, id: ts, lists: +lists || 0, items: +items || 0 }; })
    .filter((b) => /^\d{15}$/.test(b.id))
    .sort((a, b) => (a.id < b.id ? 1 : -1));

  const id = new URL(req.url).searchParams.get("id");
  if (id === null) {
    return json({ backups: parsed.map((b) => ({ id: b.id, at: new Date(+b.id).toISOString(), lists: b.lists, items: b.items })) });
  }
  const hit = parsed.find((b) => b.id === id);
  if (!hit) return json({ error: "backup not found" }, 404);
  const snap = await store.get(hit.key, { type: "json" });
  if (!snap) return json({ error: "backup not found" }, 404);
  return json({ workspace: workspaceOf(snap.doc) });
}

/** Keep a rolling set of snapshots of what is about to be overwritten. */
async function maybeSnapshot(store, userId, current, incoming, force = false) {
  if (!current) return current?.lastSnapshotAt;
  const now = Date.now();
  const before = totals(workspaceOf(current));
  const after = totals(incoming);
  const bigDrop = before.items >= 10 && after.items < before.items / 2; // e.g. "clear everything"
  const due = !current.lastSnapshotAt || now - current.lastSnapshotAt > SNAPSHOT_EVERY_MS;
  if (!due && !bigDrop && !force) return current.lastSnapshotAt;

  const key = `${userId}/${String(now).padStart(15, "0")}_${before.lists}_${before.items}`;
  await store.setJSON(key, { doc: current });
  const { blobs } = await store.list({ prefix: `${userId}/` });
  const stale = blobs.map((b) => b.key).sort().slice(0, -SNAPSHOTS_KEPT);
  await Promise.all(stale.map((k) => store.delete(k)));
  return now;
}

export default async (req) => {
  const s = readSession(req);
  if (!s) return json({ error: "not logged in" }, 401);

  const url = new URL(req.url);
  let store;
  try { store = await getStore({ name: "tierlists" }); }
  catch (e) {
    if (e?.code === "NO_STORAGE") return json({ error: "Saving to your account isn't set up on this site yet: connect a database (set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, or on Vercel add Upstash Redis, then redeploy)." }, 503);
    throw e;
  }
  const key = accountKey(s.id);

  if (url.pathname.endsWith("/backups")) {
    if (req.method === "POST") {
      // "Back up now": snapshot exactly what the account holds at this moment
      if (!sameSite(req)) return json({ error: "cross-site request refused" }, 403);
      const { data: cur } = (await store.getWithMetadata(key, { type: "json" })) || {};
      if (!cur) return json({ error: "nothing saved yet to back up" }, 404);
      const bs = await getStore({ name: "tierlist-backups" });
      await maybeSnapshot(bs, s.id, cur, workspaceOf(cur), true);
      return json({ ok: true });
    }
    if (req.method !== "GET") return new Response("Method not allowed", { status: 405, headers: noStore });
    return handleBackups(req, await getStore({ name: "tierlist-backups" }), s.id);
  }

  if (req.method === "GET") {
    const doc = (await store.getWithMetadata(key, { type: "json" }))?.data;
    if (!doc) return json({ error: "nothing saved yet" }, 404);
    try {
      return json({ rev: revOf(doc), workspace: workspaceOf(doc), savedAt: doc.savedAt });
    } catch (e) {
      console.log("unreadable saved data", e.message);
      return json({ error: "your saved data couldn't be read" }, 500);
    }
  }

  if (req.method === "PUT") {
    if (!sameSite(req)) return json({ error: "cross-site request refused" }, 403);
    const text = await req.text();
    if (text.length > LIMITS.workspaceBytes) return json({ error: "tier lists too large" }, 413);
    let body;
    try { body = JSON.parse(text); } catch { return json({ error: "invalid JSON" }, 400); }
    if (!body || typeof body !== "object") return json({ error: "invalid request" }, 400);

    const hit = await store.getWithMetadata(key, { type: "json" });
    const current = hit?.data ?? null;

    // A page loaded before this version was deployed sends the old single-list shape: never let it overwrite v2 data.
    if (!body.workspace) {
      if (current?.version === 2) return json({ error: "This page is out of date. Reload it to keep saving." }, 409);
      if (!Array.isArray(body.tiers) || typeof body.items !== "object" || !Array.isArray(body.pool)) return json({ error: "not a tier list" }, 400);
      const w = await store.setJSON(key, { items: body.items, pool: body.pool, tiers: body.tiers, savedAt: new Date().toISOString() }, hit ? { onlyIfMatch: hit.etag } : { onlyIfNew: true });
      return w?.modified === false ? json({ error: "Saved elsewhere at the same moment. Reload to continue." }, 409) : json({ ok: true });
    }

    const currentRev = revOf(current);
    if (!Number.isInteger(body.baseRev) || body.baseRev < 0) return json({ error: "baseRev is required" }, 400);
    if (body.baseRev !== currentRev) {
      return json({ error: "conflict", rev: currentRev, workspace: current ? workspaceOf(current) : null }, 409);
    }

    let ws;
    try { ({ ws } = sanitizeWorkspace(body.workspace, { strict: true })); }
    catch (e) {
      if (e instanceof SchemaError) return json({ error: e.message }, 400);
      throw e;
    }

    const lastSnapshotAt = await maybeSnapshot(await getStore({ name: "tierlist-backups" }), s.id, current, ws);
    const rev = currentRev + 1;
    // Conditional write: if another device saved between our read and this write, the store refuses and we report a conflict
    const w = await store.setJSON(key, { version: 2, rev, savedAt: new Date().toISOString(), lastSnapshotAt, workspace: ws }, hit ? { onlyIfMatch: hit.etag } : { onlyIfNew: true });
    if (w?.modified === false) {
      const latest = (await store.getWithMetadata(key, { type: "json" }))?.data ?? null;
      return json({ error: "conflict", rev: revOf(latest), workspace: latest ? workspaceOf(latest) : null }, 409);
    }
    return json({ ok: true, rev });
  }

  return new Response("Method not allowed", { status: 405, headers: noStore });
};

export const config = { path: ["/api/tierlist", "/api/tierlist/backups"] };
