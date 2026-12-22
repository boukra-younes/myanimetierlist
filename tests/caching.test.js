// What Vercel may keep and show to everyone: complete, public answers only.
import { beforeEach, describe, expect, it } from 'vitest';
import { anime } from '../server/anime.js';
import { forgetStarted } from '../server/graph.js';
import { json, shared } from '../server/http.js';

const env = { MAL_CLIENT_ID: 'k' };
const get = (q) => new Request(`https://x/api/anime?${q}`, { headers: { 'x-forwarded-for': '1.1.1.1' } });
const kept = (res) => /s-maxage=\d+/.test(res.headers.get('cache-control'));
const down = async () => new Response('', { status: 500 });

describe('answers kept at the edge', () => {
  beforeEach(() => forgetStarted());

  it('keeps nothing unless a route asks for it', () => {
    expect(json({}).headers.get('cache-control')).toBe('no-store');
    expect(kept(shared({}, 60))).toBe(true);
  });

  it('keeps rankings, searches and facts about a show, never an error', async () => {
    const list = async () => Response.json({ data: [], paging: {} });
    expect(kept(await anime(get('ranking=all'), env, list))).toBe(true);
    expect(kept(await anime(get('q=frieren'), env, list))).toBe(true);
    expect(kept(await anime(get('id=1'), env, async () => Response.json({ mean: 8 })))).toBe(true);
    for (const q of ['ranking=all', 'q=frieren', 'id=1']) expect((await anime(get(q), env, down)).headers.get('cache-control')).toBe('no-store');
    expect((await anime(get('q=ab'), env, list)).headers.get('cache-control')).toBe('no-store');
  });

  it('does not keep relations while some shows are still missing', async () => {
    for (const q of ['graph=1,2', 'related=1,2']) {
      const res = await anime(get(q), env, down);
      expect((await res.json()).missing.length).toBeGreaterThan(0);
      expect(res.headers.get('cache-control')).toBe('no-store');
    }
    const media = { idMal: 1, title: { romaji: 'Show 1' }, coverImage: {}, format: 'TV', status: 'FINISHED', genres: [], relations: { edges: [] } };
    const up = async (url) => Response.json(String(url).includes('anilist') ? { data: { Page: { media: [media] } } } : { data: [], included: [] });
    const res = await anime(get('graph=1'), env, up);
    expect((await res.json()).missing).toEqual([]);
    expect(kept(res)).toBe(true);
  });
});
