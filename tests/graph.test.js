import { beforeEach, describe, expect, it } from 'vitest';
import { allowFetch, cardTtl, forgetStarted, graph, graphTtl, mergeEdges, readAniList } from '../server/graph.js';
import { toCard } from '../shared/animeCard.js';

const media = (id, extra = {}) => ({ duration: 24, idMal: id, title: { romaji: `Show ${id}`, english: `English ${id}` }, synonyms: ['x'], coverImage: { large: `https://img/${id}.jpg` }, format: 'TV', status: 'FINISHED', episodes: 12, seasonYear: 2010 + id, genres: ['Action', 'Drama'], averageScore: 80, popularity: 1000, studios: { nodes: [{ name: 'Studio' }] }, ...extra });
const edge = (relationType, node) => ({ relationType, node: { type: 'ANIME', ...node } });

// 1 -> 2 -> 3 (sequels); 1 also has a shared-character link to 9 that is noise. 3 has no links in this answer (cut off).
const aniListAnswer = () => [
  media(1, { relations: { edges: [edge('SEQUEL', media(2, { relations: { edges: [{ relationType: 'PREQUEL', node: { type: 'ANIME', idMal: 1, format: 'TV' } }, { relationType: 'SEQUEL', node: { type: 'ANIME', idMal: 3, format: 'TV' } }] } })), edge('CHARACTER', media(9, { relations: { edges: [] } })), { relationType: 'ADAPTATION', node: { type: 'MANGA', idMal: 55 } }] } }),
];

function world({ database = true, aniListDown = false, kitsuDown = false, many = [] } = {}) {
  const log = [];
  const mapped = []; // the shows Kitsu was asked about, for each question
  const tables = { anime_graph: new Map(), anime_cards: new Map() };
  const fetchImpl = async (url, init = {}) => {
    const u = String(url);
    log.push(`${init.method ?? 'GET'} ${u.split('?')[0]}`);
    if (u.startsWith('https://graphql.anilist.co')) {
      if (aniListDown) return new Response('{}', { status: 500 });
      const { query, variables } = JSON.parse(init.body);
      const ids = variables.ids;
      const all = [...aniListAnswer(), media(2, { relations: { edges: [] } }), media(7, { relations: { edges: [] } }), ...many.map((id) => media(id, { relations: { edges: [] } }))];
      const pick = all.filter((m) => ids.includes(m.idMal));
      return new Response(JSON.stringify({ data: { Page: { media: query.includes('relations{edges') ? pick : pick.map(({ relations, ...m }) => m) } } }), { status: 200 });
    }
    if (u.startsWith('https://kitsu.io')) {
      if (kitsuDown) return new Response('{}', { status: 500 });
      if (u.includes('/mappings')) { mapped.push(new URL(u).searchParams.get('filter[externalId]').split(',')); return new Response(JSON.stringify({ data: [] }), { status: 200 }); } // none of them is on Kitsu
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }
    const table = u.match(/rest\/v1\/(\w+)/)?.[1];
    if (init.method === 'POST') { for (const row of JSON.parse(init.body)) tables[table].set(row.mal_id, row); return new Response('', { status: 201 }); }
    if (init.method === 'DELETE') return new Response('', { status: 204 });
    const ids = (u.match(/in\.\(([\d,]+)\)/)?.[1] ?? '').split(',').map(Number);
    return new Response(JSON.stringify(ids.filter((i) => tables[table]?.has(i)).map((i) => tables[table].get(i))), { status: 200 });
  };
  const env = database ? { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'k' } : {};
  const ask = async (query, who = '1.1.1.1') => (await graph(new Request(`https://x/api/anime?${query}`, { headers: { 'x-forwarded-for': who } }), env, fetchImpl)).json();
  return { log, mapped, tables, ask, fetchImpl };
}

beforeEach(() => forgetStarted());

describe('card', () => {
  it('keeps what lists need and leaves the heavy parts out', () => {
    const c = toCard({ ...media(1), description: 'long synopsis', bannerImage: 'https://b', trailer: { id: 'abc', site: 'youtube' }, tags: [{ name: 't', rank: 90 }] });
    expect(c).toEqual({ id: '1', title: 'English 1', altTitles: ['Show 1', 'x'], genres: ['Action', 'Drama'], img: 'https://img/1.jpg', format: 'TV', episodes: 12, duration: 24, airing: 'FINISHED', year: 2011, anilistScore: 80, alPopularity: 1000, studio: 'Studio' });
    expect(JSON.stringify(c)).not.toMatch(/synopsis|banner|trailer/);
    expect(toCard({ ...media(2), coverImage: { large: 'http://insecure/x.jpg' } }).img).toBeUndefined();
    expect(toCard({ title: {} })).toBeNull();
  });
});

describe('what is read from AniList', () => {
  it('records the asked shows fully, neighbours only when their own links are visible, and drops noise', () => {
    const { rows, cards, answered } = readAniList(aniListAnswer(), new Set(['1']));
    expect([...answered]).toEqual(['1']);
    expect(rows.get('1').edges).toEqual([['SEQUEL', '2', 'TV']]); // no character link, no manga
    expect(rows.get('2').edges).toEqual([['PREQUEL', '1', 'TV'], ['SEQUEL', '3', 'TV']]);
    expect(rows.has('3')).toBe(false); // nothing visible about 3: it is looked up properly later
    expect(rows.has('9')).toBe(false);
    expect([...cards.keys()].sort()).toEqual(['1', '2', '9']);
  });
  it('merges the two sources once per type and show', () => {
    expect(mergeEdges([['SEQUEL', '2', 'TV']], [['SEQUEL', '2', 'TV'], ['PREQUEL', '5', null]])).toEqual([['SEQUEL', '2', 'TV'], ['PREQUEL', '5', null]]);
  });
  it('trusts finished shows longer than airing ones, and unknown ones for a week', () => {
    const day = 24 * 3600 * 1000;
    expect(graphTtl({ st: 'FINISHED' })).toBe(14 * day);
    expect(graphTtl({ st: 'RELEASING' })).toBe(2 * day);
    expect(graphTtl({ st: null })).toBe(7 * day);
    expect(cardTtl({ st: 'FINISHED' })).toBeGreaterThan(cardTtl({ st: 'RELEASING' }));
  });
});

describe('the graph endpoint', () => {
  it('asks AniList once, saves what it learned, and answers the next visitor from the database', async () => {
    const w = world();
    const first = await w.ask('graph=1');
    expect(first.g['1']).toEqual({ f: 'TV', e: [['SEQUEL', '2', 'TV']], k: true });
    expect(first.missing).toEqual([]);
    expect(Object.keys(first.g)).toEqual(['1']); // the neighbour is saved, not part of this answer
    expect([...w.tables.anime_graph.keys()].sort()).toEqual([1, 2]);
    expect([...w.tables.anime_cards.keys()].sort()).toEqual([1, 2, 9]);
    const callsBefore = w.log.filter((l) => l.includes('graphql')).length;
    const second = await w.ask('graph=1,2');
    expect(second.g['2'].e).toEqual([['PREQUEL', '1', 'TV'], ['SEQUEL', '3', 'TV']]);
    expect(w.log.filter((l) => l.includes('graphql')).length).toBe(callsBefore); // nothing new asked of AniList
  });
  it('remembers a show AniList does not know, so it is not asked about every time', async () => {
    const w = world();
    expect((await w.ask('graph=424242')).g['424242']).toEqual({ f: null, e: [], k: true });
    const before = w.log.filter((l) => l.includes('graphql')).length;
    await w.ask('graph=424242');
    expect(w.log.filter((l) => l.includes('graphql')).length).toBe(before);
  });
  it('asks Kitsu about as many shows as one of its pages holds, and about the others the next time', async () => {
    const many = Array.from({ length: 25 }, (_, i) => 100 + i);
    const w = world({ many });
    const first = await w.ask(`graph=${many}`);
    expect(first.missing).toEqual([]);
    expect(w.mapped.map((ids) => ids.length)).toEqual([20]);
    expect(many.filter((id) => !first.g[id].k)).toEqual(many.slice(20)); // not said to be complete
    const second = await w.ask(`graph=${many}`);
    expect(w.mapped[1]).toEqual(many.slice(20).map(String));
    expect(many.every((id) => second.g[id].k)).toBe(true);
    await w.ask(`graph=${many}`);
    expect(w.mapped).toHaveLength(2);
  });
  it('says which shows it could not answer when AniList is down, and saves nothing wrong', async () => {
    const w = world({ aniListDown: true });
    expect(await w.ask('graph=1,2')).toEqual({ g: {}, missing: ['1', '2'] });
    expect(w.tables.anime_graph.size).toBe(0);
  });
  it('serves an old row when the sources fail', async () => {
    const w = world();
    w.tables.anime_graph.set(1, { mal_id: 1, fmt: 'TV', st: 'FINISHED', edges: [['SEQUEL', '2', 'TV']], k: true, fetched_at: new Date(Date.now() - 400 * 24 * 3600 * 1000).toISOString() });
    const down = world({ aniListDown: true });
    down.tables.anime_graph.set(1, w.tables.anime_graph.get(1));
    expect((await down.ask('graph=1')).g['1'].e).toEqual([['SEQUEL', '2', 'TV']]);
  });
  it('works without a database too, just without keeping anything', async () => {
    const w = world({ database: false });
    expect((await w.ask('graph=1')).g['1'].f).toBe('TV');
  });
  it('stops starting lookups for a visitor who asks too much, and says so through `missing`', async () => {
    const w = world();
    for (let i = 0; i < 40; i++) allowFetch('9.9.9.9', 'anilist');
    expect(await w.ask('graph=1', '9.9.9.9')).toEqual({ g: {}, missing: ['1'] });
    expect(w.log.filter((l) => l.includes('graphql'))).toHaveLength(0);
  });
  it('refuses bad or too many ids', async () => {
    const w = world();
    for (const q of ['graph=', 'graph=x', 'graph=1;2', `graph=${Array.from({ length: 51 }, (_, i) => i + 1)}`, `related=${Array.from({ length: 11 }, (_, i) => i + 1)}`]) {
      const res = await graph(new Request(`https://x/api/anime?${q}`), {}, w.fetchImpl);
      expect(res.status).toBe(400);
    }
  });
});

describe('the related endpoint', () => {
  it('answers in the shape the app uses, with a card for each neighbour', async () => {
    const w = world();
    const body = await w.ask('related=1');
    expect(body.r).toHaveLength(1);
    expect(body.r[0].id).toBe('1');
    expect(body.r[0].relations).toEqual([{ type: 'SEQUEL', show: expect.objectContaining({ id: '2', title: 'English 2', format: 'TV', img: 'https://img/2.jpg' }) }]);
  });
});

describe('cards saved before the length of an episode was kept', () => {
  it('are read again from AniList instead of being trusted', async () => {
    const w = world();
    w.tables.anime_cards.set(2, { mal_id: 2, st: 'FINISHED', card: { id: '2', title: 'Old card' }, fetched_at: new Date().toISOString() });
    w.tables.anime_graph.set(1, { mal_id: 1, fmt: 'TV', st: 'FINISHED', edges: [['SEQUEL', '2', 'TV']], k: true, fetched_at: new Date().toISOString() });
    const body = await w.ask('related=1');
    expect(body.r[0].relations[0].show).toEqual(expect.objectContaining({ id: '2', title: 'English 2', duration: 24 }));
    expect(w.tables.anime_cards.get(2).card.duration).toBe(24);
  });
});

describe('the cards endpoint', () => {
  it('answers with cards, keeps what it read, and says which it could not find', async () => {
    const w = world();
    const body = await w.ask('cards=2,7,424242');
    expect(Object.keys(body.c).sort()).toEqual(['2', '7']);
    expect(body.c['7']).toEqual(expect.objectContaining({ title: 'English 7', duration: 24, episodes: 12 }));
    expect(body.missing).toEqual(['424242']);
    expect([...w.tables.anime_cards.keys()].sort()).toEqual([2, 7]);
    const before = w.log.filter((l) => l.includes('graphql')).length;
    await w.ask('cards=2,7');
    expect(w.log.filter((l) => l.includes('graphql')).length).toBe(before); // second time from the database
  });
  it('accepts up to a hundred ids, no more', async () => {
    const w = world();
    const many = (n) => Array.from({ length: n }, (_, i) => i + 1).join(',');
    expect((await graph(new Request(`https://x/api/anime?cards=${many(101)}`), {}, w.fetchImpl)).status).toBe(400);
    expect((await graph(new Request(`https://x/api/anime?cards=${many(100)}`), {}, w.fetchImpl)).status).toBe(200);
  });
});

describe('the story endpoint', () => {
  const now = () => new Date().toISOString();
  const row = (id, fmt, edges) => [id, { mal_id: id, fmt, st: 'FINISHED', edges, k: true, fetched_at: now() }];
  const fill = (w, rows) => {
    for (const [id, r] of rows) w.tables.anime_graph.set(id, r);
    for (let id = 1; id < 30; id++) w.tables.anime_cards.set(id, { mal_id: id, st: 'FINISHED', card: { id: String(id), title: `Show ${id}`, duration: 24, seen: true }, fetched_at: now() });
  };
  it('answers with the whole chain, and other versions with their own sequels, in one go', async () => {
    const w = world();
    fill(w, [
      row(1, 'TV', [['SEQUEL', '2', 'TV'], ['ALTERNATIVE', '5', 'TV'], ['SIDE_STORY', '8', 'OVA']]), row(2, 'TV', [['PREQUEL', '1', 'TV'], ['SEQUEL', '3', 'TV']]), row(3, 'TV', [['PREQUEL', '2', 'TV']]),
      row(5, 'TV', [['ALTERNATIVE', '1', 'TV'], ['SEQUEL', '6', 'TV'], ['SPIN_OFF', '7', 'TV']]), row(6, 'TV', [['PREQUEL', '5', 'TV']]),
    ]);
    const body = await w.ask('story=1');
    expect(Object.keys(body.g).sort()).toEqual(['1', '2', '3', '5', '6']); // not the spin-off of another version, nor the side story's links
    expect(Object.keys(body.c).sort()).toEqual(['1', '2', '3', '5', '6', '7', '8']);
    expect(body.missing).toEqual([]);
    expect(w.log.filter((l) => l.includes('graphql'))).toHaveLength(0); // all from the database
  });
  it('goes on through an OVA that is another version, and says what it could not read', async () => {
    const w = world({ aniListDown: true });
    fill(w, [row(1, 'TV', [['ALTERNATIVE', '2', 'OVA']]), row(2, 'OVA', [['ALTERNATIVE', '1', 'TV'], ['SEQUEL', '3', 'TV']])]);
    const body = await w.ask('story=1');
    expect(Object.keys(body.g).sort()).toEqual(['1', '2']);
    expect(body.missing).toEqual(['3']);
  });
  it('takes one show at a time', async () => {
    const res = await graph(new Request('https://x/api/anime?story=1,2'), {}, world().fetchImpl);
    expect(res.status).toBe(400);
  });
});
