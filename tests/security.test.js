import { describe, expect, it } from 'vitest';
import { emptyWorkspace, newList } from '../shared/schema.js';
import { login, me } from '../server/auth.js';
import { sign } from '../server/session.js';
import { memoryStore } from '../server/storage.js';
import { backups, tierlist } from '../server/tierlist.js';

const env = { SESSION_SECRET: 's', MAL_CLIENT_ID: 'i', MAL_CLIENT_SECRET: 'c' };
const stores = () => ({ lists: memoryStore(), backups: memoryStore() });
const as = (session, method = 'GET', body, path = '/api/tierlist') => new Request(`https://x.test${path}`, {
  method, body: body && JSON.stringify(body), headers: { origin: 'https://x.test', cookie: `session=${session}` },
});
const user = (id) => sign({ id, name: 'u', exp: Date.now() + 1e6 }, 's');

describe('sessions', () => {
  it('does not accept the anonymous login cookie, or any signed value without an account id', async () => {
    const oauth = login(new Request('https://x.test/api/login'), env).headers.get('set-cookie').match(/oauth=([^;]+)/)[1];
    const tokens = sign({ access: 'a', refresh: 'r', exp: Date.now() + 1e6 }, 's');
    for (const forged of [oauth, tokens, user('7'), user(0)]) {
      expect((await me(as(forged), env)).status).toBe(401);
      expect((await tierlist(as(forged), env, stores())).status).toBe(401);
    }
    expect((await me(as(user(7)), env)).status).toBe(200);
  });
  it('rejects a tampered session', async () => {
    const [, mac] = user(7).split('.');
    const data = Buffer.from(JSON.stringify({ id: 8, exp: Date.now() + 1e6 })).toString('base64url');
    expect((await me(as(`${data}.${mac}`), env)).status).toBe(401);
  });
});

describe('account isolation', () => {
  it('keeps lists and backups apart, even for ids that share a prefix', async () => {
    const s = stores();
    const list = newList('mine');
    const workspace = { ...emptyWorkspace(), lists: { [list.id]: list } };
    expect((await tierlist(as(user(7), 'PUT', { baseRev: 0, workspace }), env, s)).status).toBe(200);
    expect((await backups(as(user(7), 'POST', undefined, '/api/tierlist/backups'), env, s)).status).toBe(200);
    expect((await tierlist(as(user(70)), env, s)).status).toBe(404);
    const other = await backups(as(user(70), 'GET', undefined, '/api/tierlist/backups'), env, s);
    expect((await other.json()).backups).toEqual([]);
  });
});
