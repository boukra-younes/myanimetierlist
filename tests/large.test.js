import { gunzipSync, gzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { emptyWorkspace, newList } from '../shared/schema.js';
import { sign } from '../server/session.js';
import { memoryStore } from '../server/storage.js';
import { tierlist } from '../server/tierlist.js';
import { saveRemote } from '../src/lib/account.js';

const env = { SESSION_SECRET: 's' };
const cookie = `session=${sign({ id: 7, exp: Date.now() + 1e6 }, 's')}`;
const stores = { lists: memoryStore(), backups: memoryStore() };
const request = (method, body, type) => new Request('https://x.test/api/tierlist', {
  method, body, headers: { origin: 'https://x.test', cookie, 'accept-encoding': 'gzip, br', ...(type && { 'content-type': type }) },
});

function big() {
  const list = newList('big');
  for (let n = 1; n <= 5000; n++) {
    list.items[n] = { id: String(n), title: `Show ${n} `.padEnd(280, 'x'), status: 'completed', score: 7, img: `https://cdn.myanimelist.net/images/anime/${n}/${'y'.repeat(400)}.jpg`, altTitles: ['z'.repeat(250)] };
    list.pool.push(String(n));
  }
  return { ...emptyWorkspace(), lists: { [list.id]: list } };
}

describe('large workspaces', () => {
  it('travel compressed both ways, under the 4.5 MB request limit', async () => {
    const workspace = big();
    expect(JSON.stringify(workspace).length).toBeGreaterThan(4.5 * 1024 * 1024);
    let sent;
    vi.stubGlobal('fetch', async (url, init) => { sent = init; return new Response('{"rev":1}'); });
    await saveRemote(0, workspace);
    vi.unstubAllGlobals();
    const body = Buffer.from(await sent.body.arrayBuffer());
    expect(body.length).toBeLessThan(1024 * 1024);
    expect((await tierlist(request('PUT', body, sent.headers['content-type']), env, stores)).status).toBe(200);
    const got = await tierlist(request('GET'), env, stores);
    expect(got.headers.get('content-encoding')).toBe('gzip');
    const down = Buffer.from(await got.arrayBuffer());
    expect(down.length).toBeLessThan(1024 * 1024);
    expect(Object.keys(Object.values(JSON.parse(gunzipSync(down)).workspace.lists)[0].items)).toHaveLength(5000);
  });
  it('refuses a small upload that inflates past the cap, and junk', async () => {
    const bomb = gzipSync('a'.repeat(20 * 1024 * 1024));
    expect((await tierlist(request('PUT', bomb, 'application/gzip'), env, stores)).status).toBe(413);
    expect((await tierlist(request('PUT', 'junk', 'application/gzip'), env, stores)).status).toBe(400);
  });
});
