import { describe, expect, it } from 'vitest';
import { share } from '../server/share.js';
import { sign } from '../server/session.js';
import { memoryStore } from '../server/storage.js';

const env = { SESSION_SECRET: 's' };
const as = (id, name = 'me') => `session=${sign({ id, name, exp: Date.now() + 1e6 }, 's')}`;
const req = (method, path, body, headers = { origin: 'https://x.test', cookie: as(7) }) =>
  new Request(`https://x.test${path}`, { method, headers, body: body && JSON.stringify(body) });
const stores = () => ({ shares: memoryStore() });
const list = { listId: 'abc123', title: 'My list', tiers: [{ name: 'S', color: '#ff7f7f', items: [{ id: '1', title: 'Show', img: 'https://img.test/1.jpg', score: 9 }] }, { name: 'A', color: 'red', items: [] }] };

describe('public links', () => {
  it('publishes, reads without logging in, updates in place and removes', async () => {
    const s = stores();
    const made = await share(req('PUT', '/api/share', list), env, s);
    expect(made.status).toBe(200);
    const { id } = await made.json();
    const read = await share(req('GET', `/api/share?id=${id}`, null, {}), env, s);
    expect(read.status).toBe(200);
    const snap = await read.json();
    expect(snap).toMatchObject({ title: 'My list', by: null });
    expect(snap.tiers[0].items[0]).toEqual({ id: '1', title: 'Show', img: 'https://img.test/1.jpg', score: 9 });
    expect(snap.tiers[1].color).toBe('#cfcfcf'); // a bad colour is replaced
    expect(JSON.stringify(snap)).not.toContain('"owner"');

    const again = await share(req('PUT', '/api/share', { ...list, title: 'Renamed' }), env, s);
    expect((await again.json()).id).toBe(id); // the link stays the same
    expect((await (await share(req('GET', `/api/share?id=${id}`, null, {}), env, s)).json()).title).toBe('Renamed');
    expect((await (await share(req('GET', '/api/share?mine=1'), env, s)).json()).shares).toEqual({ abc123: id });

    expect((await share(req('DELETE', '/api/share?list=abc123'), env, s)).status).toBe(200);
    expect((await share(req('GET', `/api/share?id=${id}`, null, {}), env, s)).status).toBe(404);
  });

  it('shows the owner name only when asked, and drops what it should not keep', async () => {
    const s = stores();
    const { id } = await (await share(req('PUT', '/api/share', { ...list, showName: true, owner: 9, tiers: [{ name: 'S', color: '#ff7f7f', items: [{ id: '1', title: 'A', img: 'http://insecure/x.jpg', score: 99, extra: 'x' }, { id: 'abc', title: 'bad id' }] }] }), env, s)).json();
    const snap = await (await share(req('GET', `/api/share?id=${id}`, null, {}), env, s)).json();
    expect(snap.by).toBe('me');
    expect(snap.tiers[0].items).toEqual([{ id: '1', title: 'A' }]);
  });

  it('refuses strangers, cross-site writes, empty lists, bad ids and other people\'s links', async () => {
    const s = stores();
    expect((await share(req('PUT', '/api/share', list, {}), env, s)).status).toBe(401);
    expect((await share(req('PUT', '/api/share', list, { cookie: as(7), origin: 'https://evil.test' }), env, s)).status).toBe(403);
    expect((await share(req('PUT', '/api/share', { listId: 'x', tiers: [{ name: 'S', items: [] }] }), env, s)).status).toBe(400);
    expect((await share(req('PUT', '/api/share', { ...list, listId: '../x' }), env, s)).status).toBe(400);
    expect((await share(req('GET', '/api/share?id=../../etc', null, {}), env, s)).status).toBe(404);
    expect((await share(req('GET', '/api/share?id=nothere0000', null, {}), env, s)).status).toBe(404);
    const { id } = await (await share(req('PUT', '/api/share', list), env, s)).json();
    // Someone else deleting the same list id removes only their own (nonexistent) link.
    await share(req('DELETE', '/api/share?list=abc123', null, { origin: 'https://x.test', cookie: as(8) }), env, s);
    expect((await share(req('GET', `/api/share?id=${id}`, null, {}), env, s)).status).toBe(200);
    expect((await share(req('GET', '/api/share?id=x', null, {}), env, null)).status).toBe(503);
  });
});
