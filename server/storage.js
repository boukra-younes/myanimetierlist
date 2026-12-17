// Key/value storage with conditional writes. Supabase in production, memory for tests.
import { randomUUID } from 'node:crypto';

export function supabaseStore(env, name, fetchImpl = fetch) {
  const base = `${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/kv`;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const q = (params) => `${base}?${new URLSearchParams({ name: `eq.${name}`, ...params })}`;
  async function call(url, init = {}, allow = []) {
    const res = await fetchImpl(url, {
      ...init,
      headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json', ...init.headers },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok && !allow.includes(res.status)) throw new Error(`storage error ${res.status}`);
    return res;
  }
  return {
    async get(k) {
      const rows = await (await call(q({ key: `eq.${k}`, select: 'value,etag' }))).json();
      return rows[0] ? { value: rows[0].value, etag: rows[0].etag } : null;
    },
    /** Returns false when a condition was not met. */
    async set(k, value, { onlyIfNew, onlyIfMatch } = {}) {
      const etag = randomUUID();
      const updated_at = new Date().toISOString();
      if (onlyIfMatch) {
        const res = await call(q({ key: `eq.${k}`, etag: `eq.${onlyIfMatch}` }), {
          method: 'PATCH', headers: { prefer: 'return=representation' }, body: JSON.stringify({ value, etag, updated_at }),
        });
        return (await res.json()).length > 0;
      }
      const res = await call(onlyIfNew ? base : `${base}?on_conflict=name,key`, {
        method: 'POST',
        headers: { prefer: onlyIfNew ? 'return=minimal' : 'return=minimal,resolution=merge-duplicates' },
        body: JSON.stringify({ name, key: k, value, etag, updated_at }),
      }, [409]);
      return res.status !== 409;
    },
    async delete(k) { await call(q({ key: `eq.${k}` }), { method: 'DELETE' }); },
    async list(prefix) {
      const rows = await (await call(q({ key: `like.${prefix}*`, select: 'key', order: 'key.desc' }))).json();
      return rows.map((r) => r.key);
    },
  };
}

export function memoryStore() {
  const data = new Map();
  return {
    async get(k) { const v = data.get(k); return v ? { value: structuredClone(v.value), etag: v.etag } : null; },
    async set(k, value, { onlyIfNew, onlyIfMatch } = {}) {
      if (onlyIfNew && data.has(k)) return false;
      if (onlyIfMatch && data.get(k)?.etag !== onlyIfMatch) return false;
      data.set(k, { value: structuredClone(value), etag: randomUUID() });
      return true;
    },
    async delete(k) { data.delete(k); },
    async list(prefix) { return [...data.keys()].filter((k) => k.startsWith(prefix)).sort().reverse(); },
  };
}

export function storesFromEnv(env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
  return { lists: supabaseStore(env, 'tierlists'), backups: supabaseStore(env, 'tierlist-backups'), shares: supabaseStore(env, 'shares'), accounts: supabaseStore(env, 'accounts') };
}
