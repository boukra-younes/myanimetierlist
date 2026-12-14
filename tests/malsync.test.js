import { describe, expect, it, vi } from 'vitest';
import { emptyWorkspace } from '../shared/schema.js';
import { mal } from '../server/mal.js';
import { sign } from '../server/session.js';
import { syncTargets } from '../src/lib/malSync.js';
import { initState, storeReducer } from '../src/lib/store.js';

const item = (id, extra) => ({ id, title: `t${id}`, status: 'completed', score: 5, ...extra });

describe('loading from MyAnimeList', () => {
  it('adds new shows, updates status and score, never moves ranked ones, and keeps removals and undo safe', () => {
    let state = initState(emptyWorkspace());
    const id = Object.keys(state.ws.lists)[0];
    const list = () => state.ws.lists[id];
    const load = (items) => { state = storeReducer(state, { type: 'malSync', items, targets: syncTargets(state.ws) }); };
    const board = (action) => { state = storeReducer(state, { type: 'board', listId: id, action }); };
    load([item('1'), item('2'), item('3', { status: 'plan_to_watch' })]);
    expect(list().pool).toEqual(['1', '2']); // Plan to Watch is not loaded by default
    board({ type: 'move', ids: ['1'], to: list().tiers[0].id });
    load([item('1', { score: 9 }), item('2'), item('4')]);
    expect(list().tiers[0].items).toEqual(['1']);
    expect(list().items['1'].score).toBe(9);
    state = storeReducer(state, { type: 'undo', listId: id });
    expect(list().pool.sort()).toEqual(['1', '2', '4']); // the newly loaded show survives undo
    board({ type: 'remove', ids: ['2'] });
    load([item('1'), item('2'), item('4')]);
    expect(Object.keys(list().items).sort()).toEqual(['1', '4']);
  });
  it('reads a private list only with the logged-in person\u2019s own token', async () => {
    const env = { SESSION_SECRET: 's', MAL_CLIENT_ID: 'i', MAL_CLIENT_SECRET: 'c' };
    const f = vi.fn(async () => new Response(JSON.stringify({ data: [], paging: {} })));
    expect((await mal(new Request('https://x.test/api/mal?me=1'), env, f)).status).toBe(401);
    expect(f).not.toHaveBeenCalled();
    const exp = Date.now() + 1e7;
    const cookie = `session=${sign({ id: 7, exp }, 's')}; mal_tok=${sign({ access: 'a', refresh: 'r', expires: exp, exp }, 's')}`;
    expect((await mal(new Request('https://x.test/api/mal?me=1', { headers: { cookie } }), env, f)).status).toBe(200);
    expect(f.mock.calls[0][0]).toContain('/v2/users/@me/animelist');
    expect(f.mock.calls[0][1].headers.authorization).toBe('Bearer a');
  });
});
