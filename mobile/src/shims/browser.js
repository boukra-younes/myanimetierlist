import { Platform } from 'react-native';
// What the shared website logic expects from a browser, for the phone: a synchronous localStorage (kept in memory,
// saved to AsyncStorage in the background, loaded once before the app starts), the site's address for its own
// "/api/..." requests, and `location`.
import AsyncStorage from '@react-native-async-storage/async-storage';

export const SITE = 'https://myanimetierlist.vercel.app';
const PREFIX = 'ls:';
const data = new Map();

const storage = {
  get length() { return data.size; },
  key: (i) => [...data.keys()][i] ?? null,
  getItem: (k) => (data.has(String(k)) ? data.get(String(k)) : null),
  setItem: (k, v) => { data.set(String(k), String(v)); AsyncStorage.setItem(PREFIX + k, String(v)).catch(() => {}); },
  removeItem: (k) => { data.delete(String(k)); AsyncStorage.removeItem(PREFIX + k).catch(() => {}); },
  clear: () => { const keys = [...data.keys()]; data.clear(); AsyncStorage.multiRemove(keys.map((k) => PREFIX + k)).catch(() => {}); },
};

let ready;
/** Loads what was saved; call once and wait before showing the app. */
export function installBrowser() {
  ready ??= (async () => {
    const keys = (await AsyncStorage.getAllKeys().catch(() => [])).filter((k) => k.startsWith(PREFIX));
    for (const [k, v] of await AsyncStorage.multiGet(keys).catch(() => [])) if (v !== null) data.set(k.slice(PREFIX.length), v);
    // On the web preview the browser's own storage is kept.
    if (typeof window === 'undefined' || !window.document) globalThis.localStorage = storage;
    globalThis.location ??= { origin: SITE, href: `${SITE}/`, protocol: 'https:', host: SITE.slice(8), hostname: SITE.slice(8), pathname: '/', search: '', hash: '' };
    const native = globalThis.fetch;
    if (!native.site) {
      const fetchSite = (input, init = {}) => {
        const url = typeof input === 'string' && input.startsWith('/') ? SITE + input : input;
        if (!(typeof input === 'string' && input.startsWith('/'))) return native(input, init);
        // The site refuses changes from other sites. A browser says where a request comes from; the app says so here.
        const headers = new Headers(init.headers);
        if (Platform.OS !== 'web') headers.set('Origin', SITE);
        return native(url, { credentials: 'include', ...init, headers });
      };
      fetchSite.site = true;
      globalThis.fetch = fetchSite;
    }
  })();
  return ready;
}
export { storage as localStorage };
