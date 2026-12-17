// Custom lists: the person's own groups of shows ("Comfort anime", "Watch with Sam"), kept as one account preference.
// A show can be in any number of them, whether it is on the boards or only saved for later.
export const MAX_LISTS = 20;
export const MAX_IN_LIST = 300;
export const MAX_TOTAL = 2000;
export const NAME_MAX = 40;

const newId = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
const cleanName = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);

/** The stored text -> [{ id, name, ids }], dropping anything that is not well formed. */
export function readCollections(raw) {
  let v;
  try { v = JSON.parse(raw || '[]'); } catch { return []; }
  if (!Array.isArray(v)) return [];
  const seen = new Set();
  let total = 0;
  const out = [];
  for (const c of v) {
    const name = cleanName(c?.name);
    if (!name || typeof c?.id !== 'string' || !/^[a-z0-9]{1,16}$/.test(c.id) || seen.has(c.id) || out.length >= MAX_LISTS) continue;
    seen.add(c.id);
    const ids = [...new Set((Array.isArray(c.ids) ? c.ids : []).map(String).filter((id) => /^\d{1,8}$/.test(id)))].slice(0, MAX_IN_LIST);
    total += ids.length;
    out.push({ id: c.id, name, ids: total > MAX_TOTAL ? ids.slice(0, Math.max(0, ids.length - (total - MAX_TOTAL))) : ids });
  }
  return out;
}

export const totalIn = (lists) => lists.reduce((n, l) => n + l.ids.length, 0);

/** A new empty list, or the same lists when the name is empty, taken or the limit is reached. */
export function createList(lists, name) {
  const clean = cleanName(name);
  if (!clean || lists.length >= MAX_LISTS || lists.some((l) => l.name.toLowerCase() === clean.toLowerCase())) return lists;
  return [...lists, { id: newId(), name: clean, ids: [] }];
}
export function renameList(lists, id, name) {
  const clean = cleanName(name);
  if (!clean || lists.some((l) => l.id !== id && l.name.toLowerCase() === clean.toLowerCase())) return lists;
  return lists.map((l) => (l.id === id ? { ...l, name: clean } : l));
}
export const deleteList = (lists, id) => lists.filter((l) => l.id !== id);

/** Puts shows in a list (those already there keep their place). The limits cap how many go in. */
export function addToList(lists, id, ids) {
  return lists.map((l) => {
    if (l.id !== id) return l;
    const room = Math.max(0, Math.min(MAX_IN_LIST - l.ids.length, MAX_TOTAL - totalIn(lists)));
    const fresh = [...new Set(ids.map(String).filter((x) => /^\d{1,8}$/.test(x) && !l.ids.includes(x)))].slice(0, room);
    return fresh.length ? { ...l, ids: [...l.ids, ...fresh] } : l;
  });
}
export const removeFromList = (lists, id, ids) => lists.map((l) => (l.id === id ? { ...l, ids: l.ids.filter((x) => !ids.map(String).includes(x)) } : l));

/** The lists a show is in. */
export const listsOf = (lists, id) => lists.filter((l) => l.ids.includes(String(id)));
