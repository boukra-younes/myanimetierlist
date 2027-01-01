import { describe, expect, it, vi } from 'vitest';
import { emptyWorkspace, newList } from '../shared/schema.js';
import { mal } from '../server/mal.js';
import { mallist, toAniList } from '../server/mallist.js';
import { sign } from '../server/session.js';
import { memoryStore } from '../server/storage.js';
import { widgets } from '../server/widgets.js';
import { applyEdits, snapshotOf, widgetLink } from '../src/lib/widgets.js';

const item = (id, more) => ({ id, title: `Show ${id}`, img: `https://cdn.myanimelist.net/${id}.jpg`, score: 0, status: 'watching', ...more });
function board() {
  const list = newList('My list');
  list.items = {
    1: item('1', { progress: 3, episodes: 12 }), 2: item('2', { progress: 10, episodes: 12 }), 3: item('3', { progress: 7 }),
    4: item('4', { status: 'completed', progress: 24, episodes: 24, duration: 24, score: 9 }), 5: item('5', { status: 'completed', progress: 1, episodes: 1, duration: 100, score: 6 }),
  };
  list.tiers[0].items = ['4', '5'];
  return list;
}
const watchlist = { 8: { id: '8', title: 'Eight', at: 1 }, 9: { id: '9', title: 'Nine', at: 2 } };

describe('what the widgets are given', () => {
  it('has the shows, the queue, the tiers and the numbers', () => {
    const s = snapshotOf({
      list: board(), watchlist, queue: ['8'], user: { id: 7, mal: { id: 7 }, ani: null }, airing: { 3: { episodes: 20, next: { episode: 9, at: 5000 } } },
      suggestions: [{ id: '4', title: 'Known' }, { id: '9', title: 'Saved' }, { id: '20', title: 'New', year: 2024, genres: ['Action', 'Drama', 'Comedy'], why: 'Because you like Show 4' }],
    });
    expect(s.account).toEqual({ id: '7', mal: true, ani: false });
    expect(s.watching.map((i) => i.id)).toEqual(['2', '1', '3']);
    expect(s.watching[2]).toEqual({ id: '3', title: 'Show 3', img: 'https://cdn.myanimelist.net/3.jpg', progress: 7, episodes: 20, next: { episode: 9, at: 5000 } });
    expect([s.queued, s.upnext]).toEqual([true, [{ id: '8', title: 'Eight' }]]);
    expect(s.tiers.rows[0]).toMatchObject({ count: 2, items: [{ id: '4' }, { id: '5' }] });
    expect(s.discover).toEqual([{ id: '20', title: 'New', why: 'Because you like Show 4', about: '2024 · Action · Drama' }]);
    expect(s.stats.map((n) => n.value)).toEqual(['2', '45', expect.any(String), '7.5']);
  });
  it('shows what was saved last while the queue is empty, and nothing of an account to a guest', () => {
    const s = snapshotOf({ list: newList('x'), watchlist, queue: [], user: null });
    expect([s.queued, s.upnext.map((i) => i.id), s.account.id, s.account.mal]).toEqual([false, ['9', '8'], '', false]);
  });
  it('says what is known of what is up next, and leaves out what was started somewhere else', () => {
    const list = board();
    list.items[9] = item('9', { status: 'completed' });
    const s = snapshotOf({ list, watchlist, queue: ['9', '8'], user: null, facts: { 8: { format: 'TV', year: 2024, episodes: 12, duration: 24 } }, rev: 4, unsaved: true });
    expect(s.upnext).toEqual([{ id: '8', title: 'Eight', about: 'TV · 2024 · 12 episodes · 4h 48m' }]);
    expect([s.planned, s.rev, s.unsaved]).toEqual([1, 4, true]);
    expect(snapshotOf({ list, watchlist, queue: [], user: null }).upnext.map((i) => i.id)).toEqual(['8']);
  });
  it('is small enough with a full collection', () => {
    const list = newList('x');
    for (let i = 1; i <= 3000; i++) list.items[i] = item(String(i), { title: 'A rather long title of a show '.repeat(3), progress: 1 });
    list.tiers.forEach((t, n) => { t.items = Object.keys(list.items).slice(n * 400, n * 400 + 400); });
    expect(JSON.stringify(snapshotOf({ list, watchlist, queue: [], user: null })).length).toBeLessThan(60_000);
  });
});

describe('what was changed on a widget', () => {
  const run = (edits) => {
    const list = board();
    const did = [];
    applyEdits(edits, {
      items: () => list.items, watchlist: () => watchlist,
      show: (id, patch, at) => did.push(['show', id, patch, at]), write: (id, patch) => did.push(['write', id, patch]),
      start: (show) => { list.items[show.id] = show; did.push(['start', show]); }, saveLater: (show) => did.push(['later', show]),
    });
    return did;
  };
  it('is only shown when it was sent, else written', () => {
    expect(run([{ id: '1', progress: 4, sent: true, at: 9 }, { id: '2', progress: 12, status: 'completed' }])).toEqual([['show', '1', { progress: 4 }, 9], ['write', '2', { progress: 12, status: 'completed' }]]);
  });
  it('starts a show from the queue, with the episodes counted on it since', () => {
    expect(run([{ id: '8', status: 'watching', start: true, show: { title: 'Eight' }, progress: 2, sent: true, at: 9 }]))
      .toEqual([['start', { id: '8', title: 'Eight', at: 1 }], ['show', '8', { progress: 2 }, 9]]);
    expect(run([{ id: '8', status: 'watching', start: true, show: { title: 'Eight' } }])).toHaveLength(1);
  });
  it('saves a suggestion once, and leaves what is gone or broken alone', () => {
    expect(run([{ id: '20', later: true, status: 'plan_to_watch', show: { title: 'New' } }, { id: '9', later: true, show: { title: 'Nine' } }, { id: '77', progress: 3 }, { id: '../1', progress: 3 }, null]))
      .toEqual([['later', { title: 'New', id: '20' }]]);
  });
});

it('a tap opens a show or a page', () => {
  expect(widgetLink('com.myanimetierlist.app://open?show=12&t=5')).toEqual({ show: '12' });
  expect(widgetLink('com.myanimetierlist.app://open?view=discover&t=5')).toEqual({ view: 'discover' });
  for (const bad of ['com.myanimetierlist.app://login?show=12', 'com.myanimetierlist.app://open?show=1x', 'com.myanimetierlist.app://open', 'nothing']) expect(widgetLink(bad)).toBeNull();
});

const env = { SESSION_SECRET: 's', MAL_CLIENT_ID: 'id', MAL_CLIENT_SECRET: 'secret' };
const exp = Date.now() + 1e7;
const cookie = `session=${sign({ id: 7, name: 'me', exp }, 's')}; mal_tok=${sign({ access: 'a1', refresh: 'r1', expires: exp, exp }, 's')}`;
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });

describe('the server for widgets', () => {
  it('gives only the shows being watched', async () => {
    const f = vi.fn(async () => reply({ data: [], paging: {} }));
    const ask = (status) => mal(new Request(`https://x.test/api/mal?me=1&status=${status}`, { headers: { cookie } }), env, f);
    expect((await ask('watching')).status).toBe(200);
    expect(new URL(f.mock.calls[0][0]).searchParams.get('status')).toBe('watching');
    expect((await ask('everything')).status).toBe(400);
  });
  it('writes to AniList only for an account that has it', async () => {
    const f = vi.fn(async () => reply({ status: 'watching', score: 0, num_episodes_watched: 5 }));
    const res = await mallist(new Request('https://x.test/api/mallist', { method: 'POST', headers: { origin: 'https://x.test', cookie }, body: JSON.stringify({ id: '5', progress: 5, ani: true }) }), env, f);
    expect(await res.json()).toEqual({ status: 'watching', score: 0, progress: 5 });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('sends an episode to AniList, and leaves shows it has in parts to the app', async () => {
    const media = (m) => vi.fn(async (url, init) => reply({ data: JSON.parse(init.body).query.startsWith('query') ? { Media: m } : { SaveMediaListEntry: { id: 1 } } }));
    const sent = (f) => f.mock.calls.slice(1).map(([, init]) => JSON.parse(init.body).variables);
    let f = media({ id: 100, episodes: 12, mediaListEntry: { status: 'CURRENT' } });
    expect(await toAniList({ id: '5', progress: 5, episodes: 12 }, 't', f)).toBe('ok');
    expect(sent(f)).toEqual([{ id: 100, progress: 5 }]);
    f = media({ id: 100, episodes: 12, mediaListEntry: { status: 'COMPLETED' } });
    await toAniList({ id: '5', progress: 11, episodes: 12 }, 't', f);
    expect(sent(f)).toEqual([{ id: 100, status: 'CURRENT', progress: 11 }]);
    f = media({ id: 100, episodes: 1, mediaListEntry: null });
    expect(await toAniList({ id: '5', progress: 1, episodes: 2 }, 't', f)).toBe('later');
    expect(sent(f)).toEqual([]);
    f = media({ id: 100, episodes: 12, mediaListEntry: { status: 'COMPLETED' } });
    expect(await toAniList({ id: '5', status: 'plan_to_watch', onlyIfMissing: true }, 't', f)).toBe('ok');
    expect(sent(f)).toEqual([]);
    expect(await toAniList({ id: '5', progress: 1 }, null, f)).toBe('later');
    expect(await toAniList({ id: '5', progress: 1 }, 't', vi.fn(async () => { throw new Error('down'); }))).toBe('later');
  });
});

describe('the widgets while the app is closed', () => {
  const entry = (id, status, more) => ({ node: { id, title: `MAL ${id}`, num_episodes: 12 }, list_status: { status, score: 0, num_episodes_watched: 0, updated_at: '2026-12-30T10:00:00Z', ...more } });
  const ask = async ({ ws, watching = [], recent = [], malCode = 200, aniCode = 200, headers = { cookie } } = {}) => {
    const stores = { lists: memoryStore(), accounts: memoryStore() };
    if (ws) await stores.lists.set('mal-7', { rev: 5, workspace: ws });
    const f = vi.fn(async (url, init) => {
      if (String(url).includes('anilist')) return reply({ data: { Page: { media: JSON.parse(init.body).variables.ids.map((id) => ({ idMal: id, episodes: 12, format: 'TV', duration: 24, seasonYear: 2024, nextAiringEpisode: id === 1 ? { episode: 6, airingAt: 9 } : null })) } } }, aniCode);
      return reply({ data: new URL(url).searchParams.get('status') ? watching : recent, paging: {} }, malCode);
    });
    const res = await widgets(new Request('https://x.test/api/mal?widgets=1', { headers }), env, stores, f);
    return { status: res.status, body: await res.json() };
  };
  const account = (queue) => {
    const ws = emptyWorkspace();
    const list = board();
    list.pool = ['1', '2', '3'];
    return { ...ws, lists: { [list.id]: list }, watchlist, prefs: { queue: { v: JSON.stringify(queue), t: 1 } } };
  };

  it('has the queue as it was last saved, on any device', async () => {
    const now = [entry(1, 'watching', { num_episodes_watched: 5 })];
    const { status, body } = await ask({ ws: account(['9', '8']), watching: now, recent: now });
    expect(status).toBe(200);
    expect(body.data.upnext).toEqual([{ id: '9', title: 'Nine', about: 'TV · 2024 · 12 episodes · 4h 48m' }, { id: '8', title: 'Eight', about: 'TV · 2024 · 12 episodes · 4h 48m' }]);
    expect(body.data.watching).toEqual([{ id: '1', title: 'Show 1', img: expect.any(String), progress: 5, episodes: 12, next: { episode: 6, at: 9000 } }]);
    expect(body.data).toMatchObject({ rev: 5, queued: true, account: { id: '7', mal: true }, tiers: { title: 'My list' } });
    expect(body.data.discover).toBeUndefined();
    expect([body.watching, body.airing]).toEqual([true, true]);
  });
  it('has what was changed on MyAnimeList itself: started, finished and newly planned', async () => {
    const started = entry(9, 'watching', { num_episodes_watched: 2 });
    let { body } = await ask({ ws: account(['9', '8']), watching: [started], recent: [started, entry(8, 'completed'), entry(30, 'plan_to_watch')] });
    expect(body.data.watching.map((i) => [i.id, i.progress])).toEqual([['9', 2]]);
    expect([body.data.queued, body.data.upnext.map((i) => i.title)]).toEqual([false, ['MAL 30']]);
    const gone = account(['8']);
    gone.deleted = { w_30: Date.now() };
    ({ body } = await ask({ ws: gone, recent: [entry(30, 'plan_to_watch')] }));
    expect(body.data.upnext.map((i) => i.id)).toEqual(['8']);
  });
  it('still has the account when MyAnimeList or AniList does not answer, and nothing for a stranger', async () => {
    const { status, body } = await ask({ ws: account(['8']), malCode: 503, aniCode: 500 });
    expect([status, body.watching, body.airing, body.data.upnext, body.data.watching.length]).toEqual([200, false, false, [{ id: '8', title: 'Eight' }], 3]);
    expect((await ask({ headers: {} })).status).toBe(401);
    expect((await ask({ ws: account([]), malCode: 401 })).status).toBe(401);
    expect((await ask({})).body.data.upnext).toEqual([]);
  });
});
