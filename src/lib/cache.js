// Metadata cache: memory first, then IndexedDB. IndexedDB is used (not localStorage) so cached metadata can never
// eat into the space the tier lists themselves are saved in. Every storage error is swallowed: a broken cache only
// means more network requests.

const DB = "anime-tier-list-metadata";
const STORE = "entries";

const done = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

/** Returns null when this browser has no IndexedDB. */
export function idbBackend(maxEntries = 1500) {
  if (typeof indexedDB === "undefined") return null;
  let opening = null;
  let writes = 0;
  const open = () => (opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "key" }).createIndex("at", "at");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
  const tx = async (mode) => (await open()).transaction(STORE, mode).objectStore(STORE);

  /** Drop the oldest entries once there are too many. */
  async function trim() {
    let extra = (await done((await tx("readonly")).count())) - maxEntries;
    if (extra <= 0) return;
    const cursorReq = (await tx("readwrite")).index("at").openCursor();
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (cursor && extra-- > 0) { cursor.delete(); cursor.continue(); }
    };
  }

  return {
    async get(key) { return done((await tx("readonly")).get(key)); },
    async set(entry) {
      await done((await tx("readwrite")).put(entry));
      if (writes++ % 50 === 0) await trim();
    },
  };
}

export function createCache({ backend = null, now = () => Date.now(), maxMemory = 800 } = {}) {
  const memory = new Map();
  const inflight = new Map();

  const remember = (entry) => {
    memory.delete(entry.key);
    memory.set(entry.key, entry);
    if (memory.size > maxMemory) memory.delete(memory.keys().next().value);
  };

  /** The stored entry, fresh or not: { key, value, at, expires } or null. */
  async function peek(key) {
    if (memory.has(key)) return memory.get(key);
    try {
      const entry = await backend?.get(key);
      if (entry) { remember(entry); return entry; }
    } catch { /* cache unavailable */ }
    return null;
  }

  /** `ttl` is milliseconds, or a function of the value. */
  async function set(key, value, ttl) {
    const at = now();
    const entry = { key, value, at, expires: at + (typeof ttl === "function" ? ttl(value) : ttl) };
    remember(entry);
    try { await backend?.set(entry); } catch { /* cache unavailable */ }
  }

  const isFresh = (entry) => !!entry && entry.expires > now();

  /**
   * Cached load. Identical requests that overlap share one call. When the load fails and an expired copy exists,
   * that copy is returned marked `stale`; otherwise the error is thrown. Errors are never cached.
   */
  function load(key, ttl, loader, { force = false } = {}) {
    if (inflight.has(key)) return inflight.get(key);
    const job = (async () => {
      const hit = await peek(key);
      if (!force && isFresh(hit)) return { value: hit.value, stale: false };
      try {
        const value = await loader();
        await set(key, value, ttl);
        return { value, stale: false };
      } catch (error) {
        if (hit) return { value: hit.value, stale: true, error };
        throw error;
      }
    })().finally(() => inflight.delete(key));
    inflight.set(key, job);
    return job;
  }

  return { peek, set, load, isFresh };
}
