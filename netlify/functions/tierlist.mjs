// Netlify Function: loads and saves the logged-in person's tier list (stored in Netlify Blobs).
import { getStore } from "@netlify/blobs";
import { readSession } from "../lib/session.mjs";

const MAX_BYTES = 3 * 1024 * 1024;
const noStore = { "Cache-Control": "no-store" };

export default async (req) => {
  const s = readSession(req);
  if (!s) return Response.json({ error: "not logged in" }, { status: 401, headers: noStore });

  const store = getStore({ name: "tierlists", consistency: "strong" });
  const key = `mal-${s.id}`;

  if (req.method === "GET") {
    const data = await store.get(key, { type: "json" });
    return data
      ? Response.json(data, { headers: noStore })
      : Response.json({ error: "nothing saved yet" }, { status: 404, headers: noStore });
  }

  if (req.method === "PUT") {
    const text = await req.text();
    if (text.length > MAX_BYTES) return Response.json({ error: "tier list too large" }, { status: 413, headers: noStore });
    let data;
    try { data = JSON.parse(text); } catch { return Response.json({ error: "invalid JSON" }, { status: 400, headers: noStore }); }
    if (!data || !Array.isArray(data.tiers) || typeof data.items !== "object" || !Array.isArray(data.pool)) {
      return Response.json({ error: "not a tier list" }, { status: 400, headers: noStore });
    }
    await store.setJSON(key, { items: data.items, pool: data.pool, tiers: data.tiers, savedAt: new Date().toISOString() });
    return Response.json({ ok: true }, { headers: noStore });
  }

  return new Response("Method not allowed", { status: 405, headers: noStore });
};

export const config = { path: "/api/tierlist" };
