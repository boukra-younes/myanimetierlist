import { sign } from '../server/session.js';
import { describe, expect, it, vi } from 'vitest';
import { emptyWorkspace, newList } from '../shared/schema.js';
import { mallist } from '../server/mallist.js';
import { sign, verify } from '../server/session.js';
import { createMalWriter } from '../src/lib/malWrite.js';
import { initState, storeReducer } from '../src/lib/store.js';

const env = { SESSION_SECRET: 's', MAL_CLIENT_ID: 'id', MAL_CLIENT_SECRET: 'secret' };
const exp = Date.now() + 1e7;
const cookies = (expires = Date.now() + 1e6) =>
  `session=${sign({ id: 7, name: 'me', exp }, 's')}; mal_tok=${sign({ access: 'a1', refresh: 'r1', expires, exp }, 's')}`;
const req = (body, cookie = cookies(), origin = 'https://x.test') =>
  new Request('https://x.test/api/mallist', { method: 'POST', headers: { origin, cookie }, body: JSON.stringify(body) });
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });

describe('/api/mallist', () => {
  it('refuses other sites, strangers and bad input without calling MAL', async () => {
    const f = vi.fn();
    expect((await mallist(req({ id: '1', score: 5 }, cookies(), 'https://evil.test'), env, f)).status).toBe(403);
    expect((await mallist(req({ id: '1', score: 5 }, ''), env, f)).status).toBe(401);
    for (const bad of [{ id: '1/../2', score: 5 }, { id: 1, score: 5 }, { id: '1', score: 11 }, { id: '1', score: '5' }, { id: '1', status: 'x' }, { id: '1' }]) {
      expect((await mallist(req(bad), env, f)).status).toBe(400);
    }
    expect(f).not.toHaveBeenCalled();
  });
  it('writes the change with the user token', async () => {
    const f = vi.fn(async () => reply({ status: 'completed', score: 9 }));
    const res = await mallist(req({ id: '5', status: 'completed', score: 9 }), env, f);
    expect(await res.json()).toEqual({ status: 'completed', score: 9, progress: 0 });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('https://api.myanimelist.net/v2/anime/5/my_list_status');
    expect([init.method, init.headers.authorization, String(init.body)]).toEqual(['PATCH', 'Bearer a1', 'status=completed&score=9']);
    expect(res.headers.get('set-cookie')).toBeNull();
  });
  it('sends the episode count, and refuses a bad one', async () => {
    const f = vi.fn(async () => reply({ status: 'watching', score: 0, num_episodes_watched: 8 }));
    const res = await mallist(req({ id: '5', progress: 8 }), env, f);
    expect(await res.json()).toEqual({ status: 'watching', score: 0, progress: 8 });
    expect(String(f.mock.calls[0][1].body)).toBe('num_watched_episodes=8');
    expect((await mallist(req({ id: '5', progress: -1 }), env, f)).status).toBe(400);
  });
  it('refreshes once on 401 and keeps the new tokens even if the change fails', async () => {
    const f = vi.fn(async (url, init) => {
      if (url.endsWith('/token')) return reply({ access_token: 'a2', refresh_token: 'r2', expires_in: 3600 });
      return init.headers.authorization === 'Bearer a1' ? reply({}, 401) : reply({}, 500);
    });
    const res = await mallist(req({ id: '5', score: 1 }), env, f);
    expect(res.status).toBe(502);
    expect(f).toHaveBeenCalledTimes(3);
    const value = res.headers.get('set-cookie').match(/mal_tok=([^;]+)/)[1];
    expect(verify(value, 's')).toMatchObject({ access: 'a2', refresh: 'r2' });
  });
  it('asks for a new login when the refresh is refused', async () => {
    const res = await mallist(req({ id: '5', score: 1 }, cookies(0)), env, vi.fn(async () => reply({}, 400)));
    expect(res.status).toBe(401);
  });
  it('never overwrites an existing entry when adding', async () => {
    const f = vi.fn(async () => reply({ my_list_status: { status: 'completed', score: 8 } }));
    const res = await mallist(req({ id: '5', status: 'plan_to_watch', onlyIfMissing: true }), env, f);
    expect(await res.json()).toEqual({ status: 'completed', score: 8, existing: true });
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe('MAL edits in the browser', () => {
  function setup(post) {
    const list = newList('A');
    const ws = { ...emptyWorkspace(), lists: { [list.id]: { ...list, items: { 1: { id: '1', title: 'x', status: 'watching', score: 4 } }, pool: ['1'] } } };
    let state = initState(ws);
    const item = () => state.ws.lists[list.id].items[1];
    const notify = vi.fn();
    const writer = createMalWriter({
      post, notify,
      current: () => ({ [list.id]: { status: item().status, score: item().score } }),
      apply: (id, byList) => { state = storeReducer(state, { type: 'malEntry', id, byList }); },
    });
    return { writer, item, notify, undoable: () => state.history };
  }
  it('shows the change at once and rolls it back when MAL refuses', async () => {
    const t = setup(async () => ({ status: 502, body: { error: 'no' } }));
    const done = t.writer.write('1', { score: 10 });
    expect(t.item().score).toBe(10);
    await done;
    expect(t.item().score).toBe(4);
    expect(t.notify).toHaveBeenCalledWith('MyAnimeList was not updated: no', true);
    expect(t.undoable()).toEqual({});
  });
  it('a failed older change does not undo a newer one', async () => {
    let n = 0;
    const t = setup(async (c) => (n++ ? { status: 200, body: c } : { status: 502, body: {} }));
    await Promise.all([t.writer.write('1', { score: 9 }), t.writer.write('1', { score: 7 })]);
    expect(t.item().score).toBe(7);
  });
  it('adopts what MAL already had', async () => {
    const t = setup(async () => ({ status: 200, body: { status: 'completed', score: 8, existing: true } }));
    await t.writer.write('1', { status: 'watching' }, { onlyIfMissing: true });
    expect(t.item()).toMatchObject({ status: 'completed', score: 8 });
  });
});

describe('removing from MyAnimeList', () => {
  const env = { MAL_CLIENT_ID: 'i', MAL_CLIENT_SECRET: 's', SESSION_SECRET: 'k' };
  const exp = Date.now() + 1e7;
  const headers = {
    origin: 'https://x.test', 'content-type': 'application/json',
    cookie: `session=${sign({ id: 1, name: 'u', exp }, 'k')}; mal_tok=${sign({ access: 'a', refresh: 'r', expires: exp, exp }, 'k')}`,
  };
  const run = async (status, extra = {}) => {
    const calls = [];
    const res = await mallist(new Request('https://x.test/api/mallist', { method: 'POST', headers, body: JSON.stringify({ id: '5', remove: true, ...extra }) }), env,
      async (url, init) => { calls.push(init.method ?? 'GET'); return Response.json(status ? { my_list_status: { status } } : {}); });
    return [await res.json(), calls];
  };
  it('deletes only a Plan to Watch entry', async () => {
    expect(await run('plan_to_watch')).toEqual([{ removed: true }, ['GET', 'DELETE']]);
    expect(await run('completed')).toEqual([{ kept: 'completed' }, ['GET']]);
    expect(await run()).toEqual([{ removed: true }, ['GET']]);
  });
  it('deletes a watched entry only when the person has confirmed removing that show', async () => {
    expect(await run('completed', { everything: true })).toEqual([{ removed: true }, ['GET', 'DELETE']]);
    expect(await run('watching', { everything: true })).toEqual([{ removed: true }, ['GET', 'DELETE']]);
    expect((await run('completed', { everything: 'yes' }))[0]).toEqual({ error: 'bad request' });
  });
});

describe('changes made while a list is being read', () => {
  it('knows which shows changed since the reading began, until they are saved everywhere', async () => {
    vi.useFakeTimers({ now: 1000 });
    try {
      let answer;
      const writer = createMalWriter({ post: () => new Promise((r) => { answer = r; }), current: () => ({}), apply: () => {}, notify: () => {} });
      const run = writer.write('5', { progress: 2 });
      vi.setSystemTime(2000); // the reading begins while the save is on its way
      expect([...writer.changedSince(2000)]).toEqual(['5']);
      await vi.advanceTimersByTimeAsync(10);
      answer({ status: 200, body: { progress: 2 } });
      await run;
      expect(writer.changedSince(2000).has('5')).toBe(true); // saved after the reading began: it may have the old state
      vi.setSystemTime(3000);
      expect(writer.changedSince(3000).size).toBe(0);
    } finally { vi.useRealTimers(); }
  });
});
