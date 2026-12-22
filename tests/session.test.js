import { beforeEach, describe, expect, it, vi } from 'vitest';

const me = (id) => ({ id, name: `user${id}`, mal: { id, name: `user${id}` }, ani: null, main: 'mal' });
let store;
let answers;
let asked;
const load = async (rememberedUser) => {
  vi.resetModules();
  store = new Map(rememberedUser ? [['atl:me', JSON.stringify(rememberedUser)]] : []);
  asked = [];
  vi.stubGlobal('localStorage', { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) });
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    asked.push(url);
    if (url !== '/api/me') return Response.json({ url });
    const next = answers.shift();
    if (!next) throw new TypeError('offline');
    return Response.json(next.body ?? {}, { status: next.status ?? 200 });
  }));
  return import('../src/lib/session.js');
};

describe('the remembered account', () => {
  beforeEach(() => { answers = []; });

  it('is shown at once, and its requests wait for the server to confirm it', async () => {
    const { startSession, accountFetch } = await load(me(7));
    answers = [{ body: me(7) }];
    expect(startSession(() => {})).toMatchObject({ id: 7 });
    await accountFetch('/api/tierlist');
    expect(asked).toEqual(['/api/me', '/api/tierlist']);
  });

  it('never sends a request for one account with the login of another', async () => {
    const { startSession, accountFetch } = await load(me(7));
    answers = [{ body: me(8) }];
    const auth = vi.fn();
    startSession(auth);
    await expect(accountFetch('/api/tierlist')).rejects.toThrow('could not be confirmed');
    expect(asked).toEqual(['/api/me']);
    expect(auth).toHaveBeenCalledWith({ user: me(8) });
    await accountFetch('/api/tierlist'); // the page of the right account may go on
    expect(JSON.parse(store.get('atl:me')).id).toBe(8);
  });

  it('is forgotten once the login has expired', async () => {
    const { startSession, accountFetch } = await load(me(7));
    answers = [{ status: 401, body: { error: 'not logged in' } }];
    const auth = vi.fn();
    startSession(auth);
    await expect(accountFetch('/api/mal?me=1')).rejects.toThrow();
    expect(auth).toHaveBeenCalledWith({ user: null });
    expect(store.has('atl:me')).toBe(false);
  });

  it('stays on screen offline, and the next request asks again', async () => {
    const { startSession, accountFetch } = await load(me(7));
    const auth = vi.fn();
    startSession(auth);
    await expect(accountFetch('/api/tierlist')).rejects.toThrow();
    expect(auth).not.toHaveBeenCalled();
    answers = [{ body: me(7) }];
    await accountFetch('/api/tierlist');
    expect(asked.at(-1)).toBe('/api/tierlist');
  });

  it('without one, the answer is passed on, also when there is no server', async () => {
    const { startSession } = await load(null);
    const auth = vi.fn();
    expect(startSession(auth)).toBeNull();
    await vi.waitFor(() => expect(auth).toHaveBeenCalledWith({ offline: true }));
  });
});
