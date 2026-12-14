// IndexedDB cache. An expired copy is still used when the source is down.
let opening;
const open = () => (opening ??= new Promise((resolve) => {
  try {
    const req = indexedDB.open('atl-cache-5', 1);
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

/** Many keys at once, for per-show records. Expired or missing keys are left out. */
export async function readMany(keys, ttl) {
  const db = await open();
  if (!db) return {};
  return new Promise((resolve) => {
    const found = {};
    try {
      const store = db.transaction('kv', 'readonly').objectStore('kv');
      let left = keys.length;
      if (!left) return resolve(found);
      for (const key of keys) {
        const req = store.get(key);
        req.onsuccess = () => { if (req.result && Date.now() - req.result.at < ttl) found[key] = req.result.value; if (!--left) resolve(found); };
        req.onerror = () => { if (!--left) resolve(found); };
      }
    } catch { resolve(found); }
  });
}

export async function writeMany(entries) {
  const db = await open();
  if (!db || !entries.length) return;
  await new Promise((resolve) => {
    try {
      const tx = db.transaction('kv', 'readwrite');
      const store = tx.objectStore('kv');
      const at = Date.now();
      for (const [key, value] of entries) store.put({ at, value }, key);
      tx.oncomplete = resolve;
      tx.onerror = resolve;
    } catch { resolve(); }
  });
}
