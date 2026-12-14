// IndexedDB cache. An expired copy is still used when the source is down.
let opening;
const open = () => (opening ??= new Promise((resolve) => {
  try {
    const req = indexedDB.open('atl-cache-2', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  } catch { resolve(null); }
}));

async function run(mode, fn) {
  const db = await open();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const req = fn(db.transaction('kv', mode).objectStore('kv'));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(undefined);
    } catch { resolve(undefined); }
  });
}

/** `ttl` may depend on the value. `force` skips a fresh copy. */
export async function cached(key, ttl, load, force = false) {
  const hit = await run('readonly', (s) => s.get(key));
  if (hit && !force && Date.now() - hit.at < (typeof ttl === 'function' ? ttl(hit.value) : ttl)) return hit.value;
  try {
    const value = await load();
    await run('readwrite', (s) => s.put({ at: Date.now(), value }, key));
    return value;
  } catch (error) {
    if (hit) return hit.value;
    throw error;
  }
}
