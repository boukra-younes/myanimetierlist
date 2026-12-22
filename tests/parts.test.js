// One MyAnimeList entry that is several on AniList ("The Final Chapters": 2 episodes, or two specials of one).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fitCount, joinParts, spreadParts } from '../src/lib/aniParts.js';
import { planSync } from '../src/lib/listSync.js';
import { maybeSplit, mendSplit } from '../shared/animeCard.js';
import { graph, forgetStarted } from '../server/graph.js';

const PARTS = [{ aniId: 11, episodes: 1 }, { aniId: 12, episodes: 1 }];
const entry = (aniId, status, extra = {}) => ({ id: '-1', aniId, entryId: aniId * 10, status, score: 0, progress: status === 'completed' ? 1 : 0, updated: 100, ...extra });
const join = (...list) => joinParts('51535', PARTS, new Map(list.map((e) => [e.aniId, e])));
const mal = (status, progress, extra = {}) => ({ id: '51535', status, score: 0, progress, episodes: 2, updated: 500, ...extra });

describe('AniList parts as one show', () => {
  it('counts the parts together', () => {
    expect(join(entry(11, 'completed'), entry(12, 'completed'))).toMatchObject({ id: '51535', status: 'completed', progress: 2, episodes: 2, entryIds: [110, 120] });
    expect(join(entry(11, 'completed'))).toMatchObject({ status: 'watching', progress: 1 }); // half of it seen
    expect(join(entry(11, 'completed'), entry(12, 'dropped'))).toMatchObject({ status: 'dropped', progress: 1 });
    expect(join(entry(11, 'plan_to_watch'))).toMatchObject({ status: 'plan_to_watch', progress: 0 });
    expect(join()).toBeNull();
  });
  it('gives each part its share of a change', () => {
    expect(spreadParts(PARTS, { status: 'completed', score: 9, progress: 2, finished: '2023-11-05', started: '2023-03-04' })).toEqual([
      { aniId: 11, status: 'completed', score: 9, progress: 1, started: '2023-03-04' }, { aniId: 12, status: 'completed', score: 9, progress: 1, finished: '2023-11-05' }]);
    expect(spreadParts(PARTS, { status: 'completed' }).map((p) => [p.aniId, p.status, p.progress])).toEqual([[11, 'completed', 1], [12, 'completed', 1]]);
    expect(spreadParts(PARTS, { progress: 1 })).toEqual([{ aniId: 11, status: 'completed', progress: 1 }, { aniId: 12, status: 'watching', progress: 0 }]);
    expect(spreadParts(PARTS, { status: 'plan_to_watch' })).toEqual([{ aniId: 11, status: 'plan_to_watch' }]);
    expect(spreadParts(PARTS, { status: 'watching', progress: 0 })).toEqual([{ aniId: 11, status: 'watching', progress: 0 }]);
  });
  it('a score alone goes to the parts on the list, and an episode taken back is taken back there', () => {
    const both = new Map([[11, { status: 'completed', progress: 1 }], [12, { status: 'completed', progress: 1 }]]);
    expect(spreadParts(PARTS, { score: 8 }, both)).toEqual([{ aniId: 11, score: 8 }, { aniId: 12, score: 8 }]);
    expect(spreadParts(PARTS, { score: 8 }, new Map([[11, both.get(11)]]))).toEqual([{ aniId: 11, score: 8 }]);
    expect(spreadParts(PARTS, { status: 'watching', progress: 0 }, both)).toEqual([{ aniId: 11, status: 'watching', progress: 0 }, { aniId: 12, status: 'plan_to_watch', progress: 0 }]);
  });
  it('an episode taken back with −1, which sends only the count, puts a finished part back to watching', () => {
    const after = new Map([[11, { status: 'completed', progress: 1 }], [12, { status: 'watching', progress: 0 }]]);
    expect(spreadParts(PARTS, { progress: 0 }, after)).toEqual([{ aniId: 11, status: 'watching', progress: 0 }, { aniId: 12, status: 'plan_to_watch', progress: 0 }]);
    const both = new Map([[11, { status: 'completed', progress: 1 }], [12, { status: 'completed', progress: 1 }]]);
    expect(spreadParts(PARTS, { progress: 1 }, both)).toEqual([{ aniId: 11, status: 'completed', progress: 1 }, { aniId: 12, status: 'watching', progress: 0 }]);
    // and forward again, from the planned second part
    const back = new Map([[11, { status: 'watching', progress: 0 }], [12, { status: 'plan_to_watch', progress: 0 }]]);
    expect(spreadParts(PARTS, { progress: 1 }, back)).toEqual([{ aniId: 11, status: 'completed', progress: 1 }, { aniId: 12, status: 'watching', progress: 0 }]);
    // one on hold stays on hold
    expect(spreadParts(PARTS, { progress: 0 }, new Map([[11, { status: 'on_hold', progress: 1 }]]))).toEqual([{ aniId: 11, progress: 0 }]);
  });
  it('writing a state and reading it back gives the same state, so the sync comes to rest', () => {
    for (const [status, progress] of [['watching', 0], ['watching', 1], ['completed', 2], ['dropped', 1], ['on_hold', 0], ['plan_to_watch', 0]]) {
      const written = spreadParts(PARTS, { status, progress, score: 7 });
      const back = join(...written.map((w) => entry(w.aniId, w.status, w)));
      expect(back).toMatchObject({ status, progress, score: 7 });
      expect(planSync([mal(status, progress, { score: 7 })], [back])).toMatchObject({ toAni: [], toMal: [] });
    }
  });
});

describe('keeping both lists the same', () => {
  it('both specials finished on AniList finish the show on MyAnimeList, whichever changed last', () => {
    const plan = planSync([mal('watching', 1)], [join(entry(11, 'completed', { score: 9 }), entry(12, 'completed'))]);
    expect(plan.toMal).toEqual([{ id: '51535', status: 'completed', score: 9, progress: 2 }]);
    expect(plan.toAni).toEqual([]);
  });
  it('once both lists agreed, taking an episode back on either one is kept', () => {
    const agreed = new Set(['51535']);
    const down = planSync([mal('watching', 0, { updated: 900 })], [join(entry(11, 'completed'))], new Set(), agreed);
    expect(down.toMal).toEqual([]);
    expect(down.toAni[0]).toMatchObject({ id: '51535', status: 'watching', progress: 0 });
    const there = planSync([mal('watching', 1)], [join(entry(11, 'watching', { updated: 900 }))], new Set(), agreed);
    expect(there.toMal[0]).toMatchObject({ status: 'watching', progress: 0 });
  });
  it('finished on MyAnimeList finishes both specials', () => {
    const plan = planSync([mal('completed', 2)], [join(entry(11, 'completed', { updated: 9000 }))]);
    expect(plan.toMal).toEqual([]);
    expect(plan.toAni[0]).toMatchObject({ id: '51535', status: 'completed', progress: 2 });
  });
});

describe('shows the two sites count differently', () => {
  const pair = (m, a, M, A) => planSync([{ id: '5', score: 0, updated: 500, episodes: M, ...m }], [{ id: '5', aniId: 9, score: 0, updated: 900, episodes: A, ...a }]);
  it('one season there, two here (13 and 26): a finished one is not copied across', () => {
    for (const [m, a] of [[{ status: 'completed', progress: 13 }, { status: 'watching', progress: 20 }], [{ status: 'watching', progress: 4 }, { status: 'completed', progress: 26 }]]) {
      const plan = pair(m, a, 13, 26);
      expect(plan).toMatchObject({ toMal: [], toAni: [], both: ['5'] });
      expect(plan.merged[0]).toMatchObject({ ...m, episodes: 13 });
    }
  });
  it('but progress both sites have is', () => {
    expect(pair({ status: 'watching', progress: 2 }, { status: 'watching', progress: 5 }, 13, 26).toMal[0]).toMatchObject({ progress: 5 });
  });
  it('a recap counted or not: finished is finished, with the count of each site', () => {
    expect(pair({ status: 'watching', progress: 5 }, { status: 'completed', progress: 13 }, 12, 13).toMal[0]).toMatchObject({ status: 'completed', progress: 12 });
    expect(pair({ status: 'completed', progress: 12 }, { status: 'completed', progress: 13 }, 12, 13)).toMatchObject({ toMal: [], toAni: [] });
    expect(fitCount({ status: 'completed', progress: 12 }, 12, 13)).toEqual({ status: 'completed', progress: 13 });
    expect(fitCount({ status: 'completed', progress: 13, finished: '2024-01-01' }, 13, 26)).toEqual({ status: 'watching', progress: 13 });
    expect(fitCount({ score: 8 }, 13, 26)).toEqual({ score: 8 });
  });
  it('what was written comes to rest', () => {
    for (const [M, A] of [[12, 11], [11, 12]]) for (const progress of [0, 5, 10, 11, 12].filter((n) => n <= M)) {
      const m = { status: progress === M ? 'completed' : 'watching', progress };
      expect(pair(m, fitCount(m, M, A), M, A)).toMatchObject({ toMal: [], toAni: [] });
    }
  });
});

describe('finding the parts', () => {
  const linked = (id, idMal, next) => ({ id, idMal, episodes: 1, relations: { edges: next ? [{ relationType: 'SEQUEL', node: { type: 'ANIME', episodes: 1, idMal: null, ...next } }] : [] } });
  let sent;
  let media;
  beforeEach(() => {
    vi.resetModules();
    sent = [];
    vi.stubGlobal('fetch', async (url, init) => {
      if (String(url).startsWith('/api/anime?id=')) return Response.json({ title: 'The Final Chapters', episodes: 2 });
      const { query } = JSON.parse(init.body);
      sent.push(query);
      if (query.startsWith('mutation')) return Response.json({ data: { s0: { id: 1 } } });
      return Response.json({ data: { Page: { media: [media] }, Media: { mediaListEntry: null } } });
    });
  });
  it('an edit is saved on both specials', async () => {
    media = linked(11, 51535, { id: 12 });
    const { aniWrite } = await import('../src/lib/anilistSync.js');
    await aniWrite('51535', { status: 'completed', progress: 2 }, { token: 't' });
    expect(sent.at(-1)).toContain('mediaId:11,status:COMPLETED,progress:1');
    expect(sent.at(-1)).toContain('mediaId:12,status:COMPLETED,progress:1');
  }, 15000);
  it('+1 and then −1 straight after arrive in order, and end where they began', async () => {
    media = linked(11, 51535, { id: 12 });
    const list = new Map([[11, { status: 'CURRENT', progress: 0 }]]); // the person's AniList
    const base = globalThis.fetch;
    vi.stubGlobal('fetch', async (url, init) => {
      const { query } = init?.body ? JSON.parse(init.body) : { query: '' };
      if (query.includes('mediaListEntry{status progress}')) return Response.json({ data: { Page: { media: [11, 12].map((id) => ({ id, mediaListEntry: list.get(id) ?? null })) } } });
      for (const [, id, args] of query.matchAll(/mediaId:(\d+),([^)]*)\)/g)) {
        const status = /status:(\w+)/.exec(args)?.[1]; const progress = /progress:(\d+)/.exec(args)?.[1];
        list.set(Number(id), { ...(list.get(Number(id)) ?? {}), ...(status && { status }), ...(progress && { progress: Number(progress) }) });
      }
      return base(url, init);
    });
    const { aniWrite } = await import('../src/lib/anilistSync.js');
    await aniWrite('51535', { progress: 1 }, { token: 't', now: 'watching' });
    expect(Object.fromEntries(list)).toEqual({ 11: { status: 'COMPLETED', progress: 1 }, 12: { status: 'CURRENT', progress: 0 } });
    await Promise.all([aniWrite('51535', { progress: 2 }, { token: 't', now: 'watching' }), aniWrite('51535', { progress: 0 }, { token: 't', now: 'watching' })]);
    expect(Object.fromEntries(list)).toEqual({ 11: { status: 'CURRENT', progress: 0 }, 12: { status: 'PLANNING', progress: 0 } });
  }, 30000);
  it('an unlinked sequel that does not add up to MyAnimeList is not a part', async () => {
    media = { ...linked(21, 7, { id: 22, episodes: 12 }), episodes: 1 };
    const { aniWrite } = await import('../src/lib/anilistSync.js');
    await aniWrite('7', { status: 'watching', progress: 1 }, { token: 't' });
    expect(sent.at(-1)).toContain('mediaId:21,status:CURRENT,progress:1');
    expect(sent.at(-1)).not.toContain('mediaId:22');
  }, 15000);
  it('puts the loaded list together, and leaves other shows alone', async () => {
    media = linked(11, 51535, { id: 12 });
    const { wholeShows } = await import('../src/lib/anilistSync.js');
    const one = { ...entry(11, 'completed'), id: '51535', title: 'Special 1', episodes: 1 };
    const other = { ...entry(31, 'watching'), id: '3', episodes: 12, title: 'Other' };
    const got = await wholeShows({ items: [one, other], loose: new Map([[12, entry(12, 'completed')]]), unmatched: 3 }, new Map([['51535', { episodes: 2, title: 'The Final Chapters' }], ['3', { episodes: 12 }]]), 't');
    expect(got.items[0]).toMatchObject({ id: '51535', title: 'The Final Chapters', status: 'completed', progress: 2, episodes: 2 });
    expect(got.items[1]).toBe(other);
    expect(got.unmatched).toBe(2);
  }, 15000);
});

describe('names and counts', () => {
  const special = { idMal: 51535, status: 'FINISHED', episodes: 1, duration: 61, title: { english: 'Final Special 1' }, relations: { edges: [{ relationType: 'SEQUEL', node: { type: 'ANIME', idMal: null } }] } };
  it('takes MyAnimeList’s only when AniList has fewer episodes', () => {
    expect(maybeSplit(special)).toBe(true);
    expect(maybeSplit({ ...special, status: 'RELEASING' })).toBe(false);
    const show = { id: '51535', title: 'Final Special 1', episodes: 1, altTitles: [] };
    expect(mendSplit(show, { title: 'Final', episodes: 2 })).toEqual({ id: '51535', title: 'Final', episodes: 2, altTitles: ['Final Special 1'] });
    expect(mendSplit(show, { title: 'Final', episodes: 1 })).toBe(show);
    expect(mendSplit(show, null)).toBe(show);
  });
  it('a stored card gets MyAnimeList’s count, compared once and kept', async () => {
    const at = new Date(Date.now() - 1000).toISOString();
    const rows = new Map([[21659, { mal_id: 21659, st: 'FINISHED', card: { id: '21659', title: 'Kill la Kill Specials', airing: 'FINISHED', episodes: 1, duration: 24 }, fetched_at: at }]]);
    let asked = 0;
    const fetchImpl = async (url, init = {}) => {
      if (String(url).includes('myanimelist')) { asked += 1; return Response.json({ title: 'X', num_episodes: 2, average_episode_duration: 1500 }); }
      if (init.method === 'POST') { for (const r of JSON.parse(init.body)) rows.set(r.mal_id, r); return new Response('', { status: 201 }); }
      return Response.json([...rows.values()]);
    };
    const env = { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'k', MAL_CLIENT_ID: 'c' };
    const ask = async () => (await (await graph(new Request('https://x/api/anime?cards=21659'), env, fetchImpl)).json()).c['21659'];
    expect(await ask()).toMatchObject({ title: 'Kill la Kill Specials', episodes: 2, duration: 25 });
    expect(await ask()).toMatchObject({ episodes: 2 });
    expect(asked).toBe(1);
    expect(rows.get(21659).fetched_at).toBe(at); // still read from AniList again when it is due
  });
  it('mends a card kept from before, once', async () => {
    forgetStarted();
    const rows = new Map([[51535, { mal_id: 51535, st: 'FINISHED', card: { id: '51535', title: 'Final Special 1', episodes: 1, duration: 61 }, fetched_at: new Date().toISOString() }]]);
    let asked = 0;
    const fetchImpl = async (url, init = {}) => {
      const u = String(url);
      if (u.includes('anilist')) { asked += 1; return Response.json({ data: { Page: { media: [special] } } }); }
      if (u.includes('myanimelist')) return Response.json({ title: 'Kanketsu-hen', alternative_titles: { en: 'Final' }, num_episodes: 2 });
      if (init.method === 'POST') { for (const r of JSON.parse(init.body)) rows.set(r.mal_id, r); return new Response('', { status: 201 }); }
      return Response.json([...rows.values()]);
    };
    const env = { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'k', MAL_CLIENT_ID: 'c' };
    const ask = async () => (await (await graph(new Request('https://x/api/anime?cards=51535'), env, fetchImpl)).json()).c['51535'];
    expect(await ask()).toMatchObject({ title: 'Final', episodes: 2 });
    expect(await ask()).toMatchObject({ title: 'Final', episodes: 2 });
    expect(asked).toBe(1);
  });
});
