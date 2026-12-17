// Public links to a tier list. The person publishes a snapshot (titles, covers, tiers, and only what they chose to
// show); anyone with the link can read it, and only the owner can replace or remove it.
import { randomBytes } from 'node:crypto';
import { json, sameSite } from './http.js';
import { currentUser, ownerOf } from './session.js';

export const LIMITS = { tiers: 30, items: 600, title: 120, name: 40, tierName: 40, url: 500, itemTitle: 200 };
const TOKEN = /^[A-Za-z0-9_-]{10,16}$/;
const LIST_ID = /^[A-Za-z0-9_-]{1,40}$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;
const MAX_BODY = 400 * 1024;

const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Whatever was sent, reduced to the shape that is stored; nothing outside it is kept. */
export function cleanSnapshot(body, by, now) {
  const tiers = [];
  let items = 0;
  for (const t of Array.isArray(body?.tiers) ? body.tiers.slice(0, LIMITS.tiers) : []) {
    const rows = [];
    for (const i of Array.isArray(t?.items) ? t.items : []) {
      if (items >= LIMITS.items) break;
      if (!/^\d{1,8}$/.test(String(i?.id))) continue;
      const title = text(i.title, LIMITS.itemTitle);
      if (!title) continue;
      const img = typeof i.img === 'string' && i.img.length <= LIMITS.url && i.img.startsWith('https://') ? i.img : undefined;
      const score = Number.isInteger(i.score) && i.score >= 1 && i.score <= 10 ? i.score : undefined;
      rows.push({ id: String(i.id), title, ...(img && { img }), ...(score && { score }) });
      items += 1;
    }
    tiers.push({ name: text(t?.name, LIMITS.tierName) || '?', color: COLOR.test(t?.color) ? t.color : '#cfcfcf', items: rows });
  }
  return { v: 1, title: text(body?.title, LIMITS.title) || 'My Anime Rankings', by: by || null, at: now, tiers };
}

export async function share(request, env, stores, now = Date.now()) {
  const url = new URL(request.url);
  if (!stores?.shares) return json({ error: 'sharing is not configured' }, 503);
  const store = stores.shares;
  const params = url.searchParams;

  // Anyone may read a published list.
  if (request.method === 'GET' && params.has('id')) {
    const id = params.get('id');
    if (!TOKEN.test(id)) return json({ error: 'not found' }, 404);
    const found = await store.get(`s/${id}`);
    if (!found) return json({ error: 'not found' }, 404);
    return json(found.value, 200, { 'cache-control': 'public, max-age=30' });
  }

  const user = currentUser(request, env);
  if (!user) return json({ error: 'not logged in' }, 401);
  if (request.method !== 'GET' && !sameSite(request)) return json({ error: 'cross-site request refused' }, 403);
  const own = (listId) => `u/${ownerOf(user)}/${listId}`;

  if (request.method === 'GET') { // which of my lists are published
    const shares = {};
    for (const key of await store.list(`u/${ownerOf(user)}/`)) {
      const entry = await store.get(key);
      if (entry?.value?.token) shares[key.split('/')[2]] = entry.value.token;
    }
    return json({ shares });
  }

  if (request.method === 'PUT') {
    const raw = await request.text();
    if (raw.length > MAX_BODY) return json({ error: 'too large' }, 413);
    let body;
    try { body = JSON.parse(raw); } catch { return json({ error: 'invalid json' }, 400); }
    if (!LIST_ID.test(body?.listId ?? '')) return json({ error: 'invalid list' }, 400);
    const snapshot = cleanSnapshot(body, body.showName ? text(user.name, LIMITS.name) : null, now);
    if (!snapshot.tiers.some((t) => t.items.length)) return json({ error: 'There is nothing ranked to share yet.' }, 400);
    const known = await store.get(own(body.listId));
    const token = known?.value?.token && TOKEN.test(known.value.token) ? known.value.token : randomBytes(9).toString('base64url');
    await store.set(`s/${token}`, snapshot);
    if (!known) await store.set(own(body.listId), { token });
    return json({ id: token });
  }

  if (request.method === 'DELETE') {
    const listId = params.get('list') ?? '';
    if (!LIST_ID.test(listId)) return json({ error: 'invalid list' }, 400);
    const known = await store.get(own(listId));
    if (known?.value?.token && TOKEN.test(known.value.token)) await store.delete(`s/${known.value.token}`);
    await store.delete(own(listId));
    return json({ removed: true });
  }
  return json({ error: 'method not allowed' }, 405);
}
