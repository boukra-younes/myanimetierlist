// Public links to a tier list.
import { accountFetch } from './session.js';

async function call(url, options) {
  const res = await accountFetch(url, options);
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

/** What is published: the tiers with their shows, and only the scores the person chooses to show. */
export function snapshotOf(list, { scores }) {
  return {
    listId: list.id, title: list.title,
    tiers: list.tiers.map((t) => ({
      name: t.name, color: t.color,
      items: t.items.map((id) => list.items[id]).filter(Boolean).map((i) => ({ id: i.id, title: i.title, img: i.img, ...(scores && i.score > 0 && { score: i.score }) })),
    })),
  };
}

export const linkFor = (id) => `${location.origin}/?share=${id}`;
export const mine = () => call('/api/share?mine=1');
export const publish = (list, { scores, showName }) =>
  call('/api/share', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...snapshotOf(list, { scores }), showName }) });
export const unpublish = (listId) => call(`/api/share?list=${encodeURIComponent(listId)}`, { method: 'DELETE' });
export const fetchShared = (id) => call(`/api/share?id=${encodeURIComponent(id)}`);
