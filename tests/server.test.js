import { describe, expect, it, vi } from 'vitest';
import { emptyWorkspace, mergeWorkspaces } from '../shared/schema.js';
import { callback, login, logout, me } from '../server/auth.js';
import { img } from '../server/img.js';
import { mal } from '../server/mal.js';
import { sign } from '../server/session.js';
import { memoryStore, supabaseStore } from '../server/storage.js';
import { backups, tierlist } from '../server/tierlist.js';
import { createSync } from '../src/lib/syncEngine.js';

const env = { SESSION_SECRET: 's', MAL_CLIENT_ID: 'id', MAL_CLIENT_SECRET: 'secret' };
const cookie = `session=${sign({ id: 7, name: 'me', exp: Date.now() + 1e6 }, 's')}`;
const req = (method, path = '/api/tierlist', body, headers = { origin: 'https://x.test', cookie }) =>
  new Request(`https://x.test${path}`, { method, headers, body: body && JSON.stringify(body) });
const stores = () => ({ lists: memoryStore(), backups: memoryStore() });
const put = (s, baseRev, workspace = emptyWorkspace(), now) => tierlist(req('PUT', '/api/tierlist', { baseRev, workspace }), env, s, now);

describe('tierlist', () => {
  it('saves, conflicts on a stale revision and validates', async () => {
    const s = stores();
    expect((await tierlist(req('GET'), env, s)).status).toBe(404);
    expect((await put(s, 0)).status).toBe(200);
    const stale = await put(s, 0);
    expect(stale.status).toBe(409);
    expect((await stale.json()).rev).toBe(1);
    expect((await put(s, 1, { version: 2, lists: 'no' })).status).toBe(400);
    expect((await put(s, 1, { lists: {} })).status).toBe(409);
  });
  it('lets only one of two racing saves win', async () => {
    const s = stores();
    const statuses = (await Promise.all([put(s, 0), put(s, 0)])).map((r) => r.status).sort();
    expect(statuses).toEqual([200, 409]);
  });
  it('refuses strangers, cross-site calls and missing storage', async () => {
    expect((await tierlist(req('GET', '/api/tierlist', null, {}), env, stores())).status).toBe(401);
    expect((await tierlist(req('PUT', '/api/tierlist', {}, { cookie, origin: 'https://evil.test' }), env, stores())).status).toBe(403);
    expect((await tierlist(req('GET'), env, null)).status).toBe(503);
    const forged = { cookie: `session=${sign({ id: 7, exp: Date.now() + 1e6 }, 'wrong')}` };
    expect((await tierlist(req('GET', '/api/tierlist', null, forged), env, stores())).status).toBe(401);
  });
  it('keeps at most 10 backups and serves them', async () => {
    const s = stores();
    for (let i = 0; i < 14; i++) await put(s, i, emptyWorkspace(), 1700000000000 + i * 3600000);
    const { backups: found } = await (await backups(req('GET', '/api/tierlist/backups'), env, s)).json();
    expect(found).toHaveLength(10);
    const one = await backups(req('GET', `/api/tierlist/backups?id=${found[0].id}`), env, s);
    expect((await one.json()).workspace.version).toBe(2);
    expect((await backups(req('GET', '/api/tierlist/backups?id=../x'), env, s)).status).toBe(400);
  });
});

describe('supabase store', () => {
  it('sends conditional writes and reports failure', async () => {
    const fake = vi.fn(async (url, init) => init.method === 'PATCH' ? Response.json([]) : new Response(null, { status: 409 }));
    const store = supabaseStore({ SUPABASE_URL: 'https://p.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k' }, 'tierlists', fake);
    expect(await store.set('mal-1', {}, { onlyIfMatch: 'e' })).toBe(false);
    expect(await store.set('mal-1', {}, { onlyIfNew: true })).toBe(false);
    expect(fake.mock.calls[0][0]).toContain('etag=eq.e');
  });
});

describe('sync engine', () => {
  const run = async (api, local = emptyWorkspace()) => {
    let ws = local;
    const seen = [];
    const engine = createSync({ api, getWorkspace: () => ws, applyWorkspace: (n) => { ws = n; }, onStatus: (s) => seen.push(s) });
    await engine.start();
    engine.stop();
    return seen;
  };
  it('says saved only after confirmation', async () => {
    expect(await run({ load: async () => ({ status: 404 }), save: async () => ({ status: 200, body: { rev: 1 } }) })).toEqual(['saving', 'saved']);
    expect(await run({ load: async () => ({ status: 404 }), save: async () => { throw new Error('net'); } })).toEqual(['saving', 'offline']);
  });
  it('never saves before the account copy has loaded', async () => {
    const save = vi.fn();
    expect(await run({ load: async () => ({ status: 503, body: { error: 'x' } }), save })).toEqual(['error']);
    expect(save).not.toHaveBeenCalled();
  });
  it('saves at once when the app is left', async () => {
    let ws = emptyWorkspace();
    const save = vi.fn(async (rev) => ({ status: 200, body: { rev: rev + 1 } }));
    const engine = createSync({ api: { load: async () => ({ status: 404 }), save }, getWorkspace: () => ws, applyWorkspace: () => {}, onStatus: () => {}, delay: 1e6 });
    await engine.start();
    engine.flush(); // nothing is waiting
    ws = { ...ws, prefs: { queue: { v: '["1"]', t: 1 } } };
    engine.changed();
    expect(save).toHaveBeenCalledTimes(1);
    engine.flush();
    await vi.waitFor(() => expect(engine.rev()).toBe(2));
    engine.stop();
  });
  it('brings in what was saved elsewhere when the app is opened again', async () => {
    let ws = emptyWorkspace();
    const queued = (v, t) => ({ ...emptyWorkspace(), prefs: { queue: { v, t } } });
    const load = vi.fn().mockResolvedValueOnce({ status: 200, body: { rev: 1, workspace: queued('["1"]', 1) } }).mockResolvedValue({ status: 200, body: { rev: 5, workspace: queued('["2"]', 2) } });
    const engine = createSync({ api: { load, save: async (rev) => ({ status: 200, body: { rev: rev + 1 } }) }, getWorkspace: () => ws, applyWorkspace: (n) => { ws = n; }, onStatus: () => {} });
    engine.reload(); // not loaded yet: nothing to read again
    expect(load).not.toHaveBeenCalled();
    await engine.start();
    expect(ws.prefs.queue.v).toBe('["1"]');
    engine.reload();
    await vi.waitFor(() => expect(ws.prefs.queue.v).toBe('["2"]'));
    expect(engine.rev()).toBeGreaterThanOrEqual(5);
    engine.stop();
  });
  it('merges after a 409 and retries', async () => {
    const holding = (id) => {
      const ws = emptyWorkspace();
      const [list] = Object.values(ws.lists);
      list.items = { [id]: { id, title: id, status: 'completed', score: 0 } };
      list.pool = [id];
      return ws;
    };
    const other = holding('2');
    let calls = 0;
    const seen = await run({ load: async () => ({ status: 404 }), save: async () => (++calls === 1 ? { status: 409, body: { rev: 3, workspace: other } } : { status: 200, body: { rev: 4 } }) }, holding('1'));
    expect(seen.at(-1)).toBe('saved');
    expect(calls).toBe(2);
  });
});

describe('auth, import and image relay', () => {
  it('logs in with a checked state and logs out', async () => {
    const start = login(req('GET', '/api/login'), env);
    const oauth = start.headers.get('set-cookie').split(';')[0];
    const state = new URL(start.headers.get('location')).searchParams.get('state');
    const fake = async (url) => Response.json(url.includes('token') ? { access_token: 'a', refresh_token: 'r', expires_in: 100 } : { id: 7, name: 'me' });
    const bad = await callback(req('GET', '/api/callback?code=c&state=nope', null, { cookie: oauth }), env, fake);
    expect(bad.headers.get('location')).toBe('/?login=failed');
    const good = await callback(req('GET', `/api/callback?code=c&state=${state}`, null, { cookie: oauth }), env, fake);
    const set = good.headers.getSetCookie();
    expect(set.filter((c) => /HttpOnly; Secure; SameSite=Lax/.test(c))).toHaveLength(3);
    const session = set.find((c) => c.startsWith('session=')).split(';')[0];
    expect(await (await me(req('GET', '/api/me', null, { cookie: session }), env)).json()).toEqual({ id: 7, name: 'me', mal: { id: 7, name: 'me' }, ani: null, main: 'mal' });
    expect(logout(req('POST', '/api/logout', null, { origin: 'https://evil.test' })).status).toBe(403);
    expect(logout(req('POST', '/api/logout')).headers.getSetCookie()).toHaveLength(2);
  });
  it('validates MAL usernames and maps pages', async () => {
    expect((await mal(req('GET', '/api/mal?username=a/b'), env)).status).toBe(400);
    const fake = async () => Response.json({ data: [{ node: { id: 1, title: 'A' }, list_status: { status: 'completed', score: 9 } }], paging: {} });
    expect(await (await mal(req('GET', '/api/mal?username=me'), env, fake)).json()).toMatchObject({ next: null, items: [{ id: '1', score: 9 }] });
  });
  it('relays only allow-listed images', async () => {
    const get = (u, f) => img(req('GET', `/api/img?url=${encodeURIComponent(u)}`), f);
    for (const u of ['http://s4.anilist.co/a', 'https://evil.test/a', 'https://u:p@s4.anilist.co/a', 'https://s4.anilist.co:8443/a']) expect((await get(u)).status).toBe(400);
    expect((await get('https://s4.anilist.co/a', async () => new Response('<html>', { headers: { 'content-type': 'text/html' } }))).status).toBe(502);
    expect((await get('https://s4.anilist.co/a', async () => new Response('x', { headers: { 'content-type': 'image/png' } }))).status).toBe(200);
  });
});
