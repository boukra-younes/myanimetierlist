// Storage for the tier-list functions. Netlify Blobs by default; Cloudflare R2 when a bucket is bound (see cf/adapter.mjs).
// Both expose the same small API: get, getWithMetadata, setJSON (with onlyIfNew / onlyIfMatch), delete, list.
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

export async function getStore({ name }) {
  if (bucket) return r2Store(bucket, name);
  return netlifyStore({ name, consistency: "strong" });
}
