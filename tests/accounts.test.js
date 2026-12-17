import { describe, expect, it } from 'vitest';
import { emptyWorkspace } from '../shared/schema.js';
import { anilistLogin, establish, unlink } from '../server/accounts.js';
import { me } from '../server/auth.js';
import { currentUser, ownerOf, sign } from '../server/session.js';
import { memoryStore } from '../server/storage.js';

const env = { SESSION_SECRET: 's', MAL_CLIENT_ID: 'id', MAL_CLIENT_SECRET: 'secret' };
const stores = () => ({ lists: memoryStore(), backups: memoryStore(), accounts: memoryStore() });
const req = (cookies = [], body, method = 'POST', path = '/api/callback') => new Request(`https://x.test${path}`, {
  method, headers: { origin: 'https://x.test', cookie: cookies.map((c) => c.split(';')[0]).join('; '), 'content-type': 'application/json' }, ...(body && { body: JSON.stringify(body) }),
});
const viewer = (id, name = `ani${id}`) => async () => Response.json({ data: { Viewer: { id, name, avatar: { large: 'https://img.test/a.png' } } } });
const TOKEN = 'a'.repeat(40);
const withItems = (n) => {
  const ws = emptyWorkspace();
  const list = Object.values(ws.lists)[0];
  for (let i = 1; i <= n; i++) { list.items[i] = { id: String(i), title: `S${i}`, status: 'completed', score: 0 }; list.pool.push(String(i)); }
  return ws;
};
const userOf = (cookies) => currentUser(req(cookies), env);

describe('accounts', () => {
  it('logs in with AniList alone, into its own account', async () => {
    const s = stores();
    const res = await anilistLogin(req(), env, s, { anilist: TOKEN }, viewer(55));
    expect(res.status).toBe(200);
    const user = userOf(res.headers.getSetCookie());
    expect(user).toMatchObject({ acct: 'al-55', name: 'ani55', ani: { id: 55 } });
    expect(user.mal).toBeUndefined();
    expect(ownerOf(user)).toBe('al-55');
    expect((await anilistLogin(req(), env, s, { anilist: 'short' }, viewer(55))).status).toBe(400);
    expect((await anilistLogin(req(), env, s, { anilist: TOKEN }, async () => new Response('', { status: 401 }))).status).toBe(401);
  });

  it('links AniList to a MAL account; either login then opens it, and the AniList token follows the account', async () => {
    const s = stores();
    const mal = await establish(req(), env, s, { kind: 'mal', identity: { id: 7, name: 'me' }, tok: { access: 'a', refresh: 'r', expires: Date.now() + 1e6 } });
    await s.lists.set('mal-7', { rev: 1, workspace: withItems(5) });
    const linked = await anilistLogin(req(mal.cookies), env, s, { anilist: TOKEN, link: true }, viewer(55));
    expect(userOf(linked.headers.getSetCookie())).toMatchObject({ acct: 'mal-7', mal: { id: 7 }, ani: { id: 55 } });
    // Another device logs in with AniList: same account, and it gets the MAL login too.
    const other = await anilistLogin(req(), env, s, { anilist: TOKEN }, viewer(55));
    const set = other.headers.getSetCookie();
    expect(userOf(set).acct).toBe('mal-7');
    expect(set.some((c) => c.startsWith('mal_tok=') && !c.startsWith('mal_tok=;'))).toBe(true);
    const tok = await (await me(req(set, null, 'GET', '/api/me?token=1'), env, fetch, s)).json();
    expect(tok).toMatchObject({ id: 7, main: 'mal', ani: { id: 55 }, anilistToken: TOKEN });
  });

  it('keeps the account with more saved shows when two become one, and backs up the other', async () => {
    const s = stores();
    const ani = await anilistLogin(req(), env, s, { anilist: TOKEN }, viewer(55));
    await s.lists.set('al-55', { rev: 1, workspace: withItems(2) });
    await s.lists.set('mal-7', { rev: 1, workspace: withItems(9) });
    const done = await establish(req(ani.headers.getSetCookie()), env, s, { kind: 'mal', identity: { id: 7, name: 'me' }, tok: { access: 'a', refresh: 'r', expires: 1 }, link: true });
    expect(done.session.acct).toBe('mal-7');
    expect(await s.backups.list('mal-7/')).toHaveLength(1);
    // The old AniList-only session is moved over when it next asks who it is.
    const old = await me(req(ani.headers.getSetCookie(), null, 'GET', '/api/me'), env, fetch, s);
    expect(userOf(old.headers.getSetCookie()).acct).toBe('mal-7');
  });

  it('refuses linking an identity that already belongs with someone else, and unlinks only the added login', async () => {
    const s = stores();
    const a = await establish(req(), env, s, { kind: 'mal', identity: { id: 7, name: 'me' }, tok: { access: 'a', refresh: 'r', expires: 1 } });
    await anilistLogin(req(a.cookies), env, s, { anilist: TOKEN, link: true }, viewer(55));
    const b = await establish(req(), env, s, { kind: 'mal', identity: { id: 8, name: 'you' }, tok: { access: 'a', refresh: 'r', expires: 1 } });
    const clash = await anilistLogin(req(b.cookies), env, s, { anilist: TOKEN, link: true }, viewer(55));
    expect(clash.status).toBe(409);
    const relinked = await anilistLogin(req(), env, s, { anilist: TOKEN }, viewer(55));
    const cookies = relinked.headers.getSetCookie();
    expect((await unlink(req(cookies, { unlink: 'mal' }, 'POST', '/api/me'), env, s)).status).toBe(400); // made with MAL
    const off = await unlink(req(cookies, { unlink: 'ani' }, 'POST', '/api/me'), env, s);
    expect(userOf(off.headers.getSetCookie())).toMatchObject({ acct: 'mal-7' });
    expect(userOf(off.headers.getSetCookie()).ani).toBeUndefined();
    const alone = await anilistLogin(req(), env, s, { anilist: TOKEN }, viewer(55));
    expect(userOf(alone.headers.getSetCookie()).acct).toBe('al-55');
  });

  it('reads sessions from before accounts', () => {
    const old = `session=${sign({ id: 7, name: 'me', exp: Date.now() + 1e6 }, 's')}`;
    expect(userOf([old])).toMatchObject({ acct: 'mal-7', mal: { id: 7 } });
  });
});
