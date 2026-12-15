import { afterEach, describe, expect, it, vi } from 'vitest';
import { kitsuLinks, links } from '../server/links.js';

// A tiny fake of Kitsu: MAL 9253 (Kitsu 1) has an alternative version (Kitsu 2 = MAL 32188);
// MAL 30484 (Kitsu 3) has the first show and that alternative version as prequels; MAL 777 is not on Kitsu.
const mal = { 1: '9253', 2: '32188', 3: '30484' };
function fakeKitsu(calls = []) {
  return async (url) => {
    calls.push(String(url));
    const u = new URL(url);
    const body = (data, extra = {}) => new Response(JSON.stringify({ data, ...extra }), { status: 200 });
    if (u.pathname.endsWith('/mappings')) {
      const wanted = u.searchParams.get('filter[externalId]').split(',');
      const reverse = Object.entries(mal).filter(([, m]) => wanted.includes(m));
      return body(reverse.map(([k, m]) => ({ attributes: { externalId: m }, relationships: { item: { data: { type: 'anime', id: k } } } })));
    }
    if (u.pathname.endsWith('/media-relationships')) {
      const sources = u.searchParams.get('filter[sourceId]').split(',');
      const all = [
        ['1', '2', 'alternative_version'], ['1', '9', 'adaptation'], ['3', '1', 'prequel'], ['3', '2', 'prequel'], ['3', '6', 'alternative_setting'],
      ].filter(([s]) => sources.includes(s));
      return body(all.map(([s, d, role]) => ({ attributes: { role }, relationships: { source: { data: { type: 'anime', id: s } }, destination: { data: { type: d === '9' ? 'manga' : 'anime', id: d } } } })),
        { meta: { count: all.length }, included: [{ type: 'anime', id: '1', attributes: { subtype: 'TV' } }, { type: 'anime', id: '2', attributes: { subtype: 'special' } }, { type: 'anime', id: '3', attributes: { subtype: 'TV' } }] });
    }
    if (u.pathname.endsWith('/anime')) {
      const ids = u.searchParams.get('filter[id]').split(',').filter((k) => mal[k]);
      return body(ids.map((k) => ({ id: k, attributes: { subtype: k === '2' ? 'special' : 'TV' }, relationships: { mappings: { data: [{ type: 'mappings', id: `m${k}` }] } } })),
        { included: ids.map((k) => ({ type: 'mappings', id: `m${k}`, attributes: { externalSite: 'myanimelist/anime', externalId: mal[k] } })) });
    }
    return new Response('{}', { status: 404 });
  };
}

describe('links from the second source', () => {
  it('turns Kitsu relations into links between MyAnimeList ids, in AniList names', async () => {
    const out = await kitsuLinks(['9253', '30484', '777'], fakeKitsu(), Date.now() + 5000);
    expect(out.get('9253')).toEqual([['ALTERNATIVE', '32188', 'SPECIAL']]); // manga adaptation dropped
    expect(out.get('30484').sort()).toEqual([['PREQUEL', '32188', 'SPECIAL'], ['PREQUEL', '9253', 'TV']]); // alternative setting dropped
    expect(out.get('777')).toEqual([]); // not on Kitsu: answered, nothing to add
  });
  it('refuses bad ids', async () => {
    for (const bad of ['', 'x', '1,2;3', Array.from({ length: 21 }, (_, i) => i + 1).join(',')]) {
      expect((await links(new URLSearchParams({ links: bad }), {}, fakeKitsu())).status).toBe(400);
    }
  });
  it('answers from the database when it is fresh, and asks Kitsu only for the rest, then saves them', async () => {
    const env = { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'k' };
    const kitsuCalls = [];
    const saved = [];
    const kitsu = fakeKitsu(kitsuCalls);
    const fetchImpl = async (url, init) => {
      const text = String(url);
      if (text.startsWith('https://db.example')) {
        if (init?.method === 'POST') { saved.push(JSON.parse(init.body)); return new Response('', { status: 201 }); }
        return new Response(JSON.stringify([{ mal_id: 9253, edges: [['SEQUEL', '1', 'TV']], fetched_at: new Date().toISOString() }]), { status: 200 });
      }
      return kitsu(url);
    };
    const body = await (await links(new URLSearchParams({ links: '9253,30484' }), env, fetchImpl)).json();
    expect(body.links['9253']).toEqual([['SEQUEL', '1', 'TV']]); // from the database, not asked again
    expect(body.links['30484']).toHaveLength(2);
    expect(body.missing).toEqual([]);
    expect(kitsuCalls.some((u) => u.includes('externalId%5D=9253') || u.includes('externalId]=9253'))).toBe(false);
    expect(saved[0].map((r) => r.mal_id)).toEqual([30484]);
  });
  it('says which are missing when Kitsu cannot be reached', async () => {
    const body = await (await links(new URLSearchParams({ links: '9253' }), {}, async () => { throw new Error('down'); })).json();
    expect(body).toEqual({ links: {}, missing: ['9253'] });
  });
});

describe('otherLinks in the browser', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('keeps only well-formed links and shrugs off a failing server', async () => {
    const { otherLinks } = await import('../src/lib/anilist.js');
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ links: {
      9253: [['SEQUEL', '30484', 'TV'], ['BOGUS', '1', 'TV'], ['PREQUEL', 'x', null], ['ALTERNATIVE', 5, null], 'nope'], bad: [], 30484: 'nope',
    } }), { status: 200 }));
    expect(await otherLinks(['9253'])).toEqual({ 9253: [['SEQUEL', '30484', 'TV'], ['ALTERNATIVE', '5', null]] });
    vi.stubGlobal('fetch', async () => { throw new Error('offline'); });
    expect(await otherLinks(['9253'])).toEqual({});
  });
});

describe('limit on Kitsu lookups', () => {
  it('stops asking Kitsu for one visitor over the limit, but still answers from what is saved', async () => {
    const { allowKitsu, forgetAsked } = await import('../server/links.js');
    forgetAsked();
    const t = 1_000_000;
    const results = Array.from({ length: 41 }, () => allowKitsu('1.2.3.4', t));
    expect(results.slice(0, 40).every(Boolean)).toBe(true);
    expect(results[40]).toBe(false);
    expect(allowKitsu('5.6.7.8', t)).toBe(true); // another visitor is not held back
    expect(allowKitsu('1.2.3.4', t + 61000)).toBe(true); // a minute later it is open again
    forgetAsked();
  });
  it('does not call Kitsu at all when the limit is used up', async () => {
    const { allowKitsu, forgetAsked } = await import('../server/links.js');
    forgetAsked();
    for (let i = 0; i < 40; i++) allowKitsu('9.9.9.9');
    let called = 0;
    const request = new Request('https://x/api/anime?links=9253', { headers: { 'x-forwarded-for': '9.9.9.9' } });
    const body = await (await links(new URLSearchParams({ links: '9253' }), {}, async () => { called++; throw new Error('no'); }, request)).json();
    expect(called).toBe(0);
    expect(body).toEqual({ links: {}, missing: ['9253'] });
    forgetAsked();
  });
});
