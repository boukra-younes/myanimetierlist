// Storage for the tier-list functions. Netlify Blobs by default; Cloudflare R2 when a bucket is bound (see cf/adapter.mjs).
// Both expose the same small API: get, getWithMetadata, setJSON (with onlyIfNew / onlyIfMatch), delete, list.
import { createHash } from "node:crypto";
import { getStore as netlifyStore } from "@netlify/blobs";

let bucket = null;
export const useBucket = (b) => { bucket = b; };
export const hasBucket = () => !!bucket;

export function r2Store(b, name) {
  const p = `${name}/`;
  return {
    async get(key) {
      const o = await b.get(p + key);
      return o ? o.json() : null;
    },
    async getWithMetadata(key) {
      const o = await b.get(p + key);
      return o ? { data: await o.json(), etag: o.etag } : null;
    },
    async setJSON(key, value, opts = {}) {
      const onlyIf = opts.onlyIfNew ? { etagDoesNotMatch: "*" } : opts.onlyIfMatch !== undefined ? { etagMatches: opts.onlyIfMatch } : undefined;
      const o = await b.put(p + key, JSON.stringify(value), { httpMetadata: { contentType: "application/json" }, ...(onlyIf ? { onlyIf } : {}) });
      return o ? { modified: true, etag: o.etag } : { modified: false }; // R2 returns null when the precondition fails
    },
    async delete(key) { await b.delete(p + key); },
    async list({ prefix = "" } = {}) {
      const blobs = [];
      let cursor;
      do {
        const r = await b.list({ prefix: p + prefix, cursor });
        blobs.push(...r.objects.map((o) => ({ key: o.key.slice(p.length) })));
        cursor = r.truncated ? r.cursor : undefined;
      } while (cursor);
      return { blobs };
    },
  };
}

// Redis over HTTP (Upstash, e.g. the Vercel Marketplace integration). Conditional writes are done atomically with small Lua scripts;
// the "etag" of a value is the sha1 of its JSON text, which Redis can compute itself (redis.sha1hex).
export const LUA_SET_IF_MATCH = "local c=redis.call('GET',KEYS[1]); if c and redis.sha1hex(c)==ARGV[1] then redis.call('SET',KEYS[1],ARGV[2]); return 1 end; return 0";
const sha1 = (text) => createHash("sha1").update(text).digest("hex");

export function redisStore({ url, token, fetchImpl = fetch }, name) {
  const p = `${name}:`;
  const cmd = async (...args) => {
    const r = await fetchImpl(url, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(args) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.error) throw new Error(d.error || `Redis HTTP ${r.status}`);
    return d.result;
  };
  return {
    async get(key) { const v = await cmd("GET", p + key); return v == null ? null : JSON.parse(v); },
    async getWithMetadata(key) { const v = await cmd("GET", p + key); return v == null ? null : { data: JSON.parse(v), etag: sha1(v) }; },
    async setJSON(key, value, opts = {}) {
      const text = JSON.stringify(value);
      if (opts.onlyIfNew) return (await cmd("SET", p + key, text, "NX")) === "OK" ? { modified: true, etag: sha1(text) } : { modified: false };
      if (opts.onlyIfMatch !== undefined) return (await cmd("EVAL", LUA_SET_IF_MATCH, 1, p + key, opts.onlyIfMatch, text)) === 1 ? { modified: true, etag: sha1(text) } : { modified: false };
      await cmd("SET", p + key, text);
      return { modified: true, etag: sha1(text) };
    },
    async delete(key) { await cmd("DEL", p + key); },
    async list({ prefix = "" } = {}) {
      const blobs = []; let cursor = "0";
      do {
        const [next, keys] = await cmd("SCAN", cursor, "MATCH", `${p}${prefix}*`, "COUNT", 200);
        blobs.push(...keys.map((k) => ({ key: k.slice(p.length) })));
        cursor = String(next);
      } while (cursor !== "0");
      return { blobs: [...new Map(blobs.map((b) => [b.key, b])).values()] };
    },
  };
}

// Supabase (Postgres) through its REST API (PostgREST) with the server-only service-role key: no extra dependency.
// One generic table `kv(name, key, value, etag)`; conditional writes are a filtered PATCH / an INSERT that hits the primary key.
export function supabaseStore({ url, key, fetchImpl = fetch }, name) {
  const base = `${url.replace(/\/$/, "")}/rest/v1/kv`;
  const H = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  const q = (k) => `name=eq.${encodeURIComponent(name)}&key=eq.${encodeURIComponent(k)}`;
  const call = async (path, init = {}) => {
    const r = await fetchImpl(`${base}${path}`, { ...init, headers: { ...H, ...(init.headers || {}) } });
    if (r.status === 409) return { conflict: true };
    if (!r.ok) throw new Error(`Supabase HTTP ${r.status}`);
    return { data: r.status === 204 ? null : await r.json().catch(() => null) };
  };
  const row = async (k) => (await call(`?${q(k)}&select=value,etag`)).data?.[0] || null;
  const newEtag = () => globalThis.crypto.randomUUID();
  return {
    async get(k) { return (await row(k))?.value ?? null; },
    async getWithMetadata(k) { const r = await row(k); return r ? { data: r.value, etag: r.etag } : null; },
    async setJSON(k, value, opts = {}) {
      const etag = newEtag();
      if (opts.onlyIfNew) {
        const r = await call("", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ name, key: k, value, etag }) });
        return r.conflict ? { modified: false } : { modified: true, etag };
      }
      if (opts.onlyIfMatch !== undefined) {
        const r = await call(`?${q(k)}&etag=eq.${encodeURIComponent(opts.onlyIfMatch)}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ value, etag }) });
        return r.data?.length ? { modified: true, etag } : { modified: false };
      }
      await call("?on_conflict=name,key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ name, key: k, value, etag }) });
      return { modified: true, etag };
    },
    async delete(k) { await call(`?${q(k)}`, { method: "DELETE" }); },
    async list({ prefix = "" } = {}) {
      const like = encodeURIComponent(`${prefix.replace(/[%_*]/g, "")}*`);
      const r = await call(`?name=eq.${encodeURIComponent(name)}&key=like.${like}&select=key&limit=1000`);
      return { blobs: (r.data || []).map((x) => ({ key: x.key })) };
    },
  };
}

const supabaseConf = () => {
  const e = globalThis.process?.env || {};
  const url = e.SUPABASE_URL, key = e.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? { url, key } : null;
};

const redisConf = () => {
  const e = globalThis.process?.env || {};
  const url = e.KV_REST_API_URL || e.UPSTASH_REDIS_REST_URL, token = e.KV_REST_API_TOKEN || e.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url, token } : null;
};

export async function getStore({ name }) {
  if (bucket) return r2Store(bucket, name);
  const sc = supabaseConf();
  if (sc) return supabaseStore(sc, name);
  const rc = redisConf();
  if (rc) return redisStore(rc, name);
  try {
    return netlifyStore({ name, consistency: "strong" });
  } catch (e) {
    if (e?.name === "MissingBlobsEnvironmentError") throw Object.assign(new Error("no storage configured"), { code: "NO_STORAGE" });
    throw e;
  }
}
