// In-memory stand-in for Netlify Blobs (with ETag conditional writes), shared by the function tests.
export const stores = new Map();
let tick = 0;
const make = (m) => ({
  get: async (k) => (m.has(k) ? structuredClone(m.get(k).v) : null),
  getWithMetadata: async (k) => (m.has(k) ? { data: structuredClone(m.get(k).v), etag: m.get(k).e } : null),
  setJSON: async (k, v, o = {}) => {
    if (o.onlyIfNew && m.has(k)) return { modified: false };
    if (o.onlyIfMatch !== undefined && (!m.has(k) || m.get(k).e !== o.onlyIfMatch)) return { modified: false };
    m.set(k, { v: structuredClone(v), e: `e${++tick}` });
    return { modified: true, etag: `e${tick}` };
  },
  delete: async (k) => { m.delete(k); },
  list: async ({ prefix = "" } = {}) => ({ blobs: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }),
});
export const getStore = ({ name }) => {
  if (!stores.has(name)) stores.set(name, new Map());
  return make(stores.get(name));
};
