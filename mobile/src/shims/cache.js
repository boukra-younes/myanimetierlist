// Phone version of the website's cache (src/lib/cache.js uses IndexedDB): same functions, kept in AsyncStorage.
import AsyncStorage from '@react-native-async-storage/async-storage';

const K = (key) => `cache:${key}`;
const read = async (key) => { try { return JSON.parse(await AsyncStorage.getItem(K(key))); } catch { return null; } };

/** `ttl` may depend on the value. `force` skips a fresh copy. An expired copy is still used when the source is down. */
export async function cached(key, ttl, load, force = false) {
  const hit = await read(key);
  if (hit && !force && Date.now() - hit.at < (typeof ttl === 'function' ? ttl(hit.value) : ttl)) return hit.value;
  try {
    const value = await load();
    await AsyncStorage.setItem(K(key), JSON.stringify({ at: Date.now(), value })).catch(() => {});
    return value;
  } catch (error) {
    if (hit) return hit.value;
    throw error;
  }
}

/** Many keys at once. Expired or missing keys are left out. */
export async function readMany(keys, ttl) {
  const found = {};
  if (!keys.length) return found;
  try {
    for (const [k, raw] of await AsyncStorage.multiGet(keys.map(K))) {
      try { const v = JSON.parse(raw); if (v && Date.now() - v.at < ttl) found[k.slice(6)] = v.value; } catch { /* skip */ }
    }
  } catch { /* nothing cached */ }
  return found;
}

export async function writeMany(entries) {
  if (!entries.length) return;
  const at = Date.now();
  await AsyncStorage.multiSet(entries.map(([k, value]) => [K(k), JSON.stringify({ at, value })])).catch(() => {});
}
