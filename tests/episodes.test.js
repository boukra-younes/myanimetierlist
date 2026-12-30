import { describe, expect, it } from 'vitest';
import { milestones, nextMilestone, stamp } from '../src/lib/milestones.js';
import { average, hereOf, readSeries, seenTest, whichEpisode } from '../src/lib/episodes.js';
import { airedCounts, episodes } from '../server/episodes.js';
import { anilistTitles, jikanTitles, kitsuStep } from '../server/names.js';
import { sanitizeItem } from '../shared/schema.js';
import { initState, storeReducer } from '../src/lib/store.js';
import { emptyWorkspace } from '../shared/schema.js';
import { nameKey } from '../shared/nameKey.js';

describe('milestones', () => {
  it('uses quarters for a season and hundreds for a long show', () => {
    expect(milestones(28).map((m) => [m.at, m.label])).toEqual([[7, 'Quarter'], [14, 'Halfway'], [21, 'Three quarters'], [28, 'Finale']]);
    expect(milestones(1122, 487).slice(0, 3).map((m) => m.at)).toEqual([100, 200, 300]);
    expect(milestones(1122, 487).at(-1)).toEqual({ at: 1122, label: 'Finale' });
    expect(nextMilestone(1122, 487)).toEqual({ at: 500, label: '500 episodes' });
    // Still airing with no count: the next hundred.
    expect(nextMilestone(0, 1130)).toEqual({ at: 1200, label: '1200 episodes' });
    expect(milestones(2).map((m) => m.at)).toEqual([1, 2]);
  });

  it('dates milestones passed now, and leaves the date unknown for ones passed before tracking', () => {
    const now = 1000;
    expect(stamp({}, { episodes: 12, progress: 7 }, now)).toEqual({ 3: 0, 6: 0 });
    expect(stamp({ progress: 5, marks: { 3: 0 } }, { episodes: 12, progress: 6 }, now)).toEqual({ 3: 0, 6: 1000 });
    expect(stamp({ progress: 6, marks: { 3: 0, 6: 1000 } }, { episodes: 12, progress: 4 }, now)).toEqual({ 3: 0 });
  });

  it('keeps progress and its dates through the store and saving', () => {
    const ws = emptyWorkspace();
    const list = Object.values(ws.lists)[0];
    list.items['5'] = { id: '5', title: 'A', status: 'watching', score: 0, progress: 5, episodes: 12 };
    list.pool.push('5');
    const s = storeReducer(initState(ws), { type: 'malEntry', id: '5', byList: { [list.id]: { progress: 6 } } });
    const item = s.ws.lists[list.id].items['5'];
    expect(item.progress).toBe(6);
    expect(item.marks['6']).toBeGreaterThan(0);
    expect(sanitizeItem(item, '5')).toMatchObject({ progress: 6, episodes: 12, marks: item.marks });
  });
});

describe('the seasons on the page', () => {
  const eps = (...ratings) => ratings.map((r, i) => [r, r ? 100 : 0, `E${i + 1}`, `tt${i}`]);
  // Season 1, season 2 in two parts, a season IMDb does not have with the others, and two OVAs.
  const series = readSeries({
    found: true,
    seasons: [
      { id: '1', title: 'Show', n: 3, no: 1, part: null, name: null, also: null, episodes: eps(8, 9, 7) },
      { id: '2', title: 'Show 2', n: 2, no: 2, part: 1, name: 'The Sea', also: null, episodes: eps(8, 8) },
      { id: '3', title: 'Show 2 Part 2', n: 2, no: 2, part: 2, name: 'The Sea', also: 'The Shore', episodes: eps(9, null) },
      { id: '4', title: 'Show: Arc', n: 5, no: null, part: null, name: 'Arc', also: null, episodes: null },
    ],
    extras: [{ id: '8', name: 'Beach', after: 0, episodes: eps(6) }, { id: null, name: null, after: 2, episodes: eps(7, 7) }],
  });
  const at = (x, n) => series.seasons[x].episodes[n - 1];
  const extra = (i, n = 1) => series.extras[i].episodes[n - 1];
  const list = (...items) => Object.fromEntries(items.map(([id, status, progress]) => [id, { id, status, progress }]));

  it('keeps the parts of a season together and says which episode is which', () => {
    expect(series.groups.map((g) => [g.label, g.name, g.parts.map((s) => s.id)])).toEqual([['Season 1', null, ['1']], ['Season 2', 'The Sea', ['2', '3']], ['Arc', null, ['4']]]);
    expect([whichEpisode(series, at(0, 2)), whichEpisode(series, at(2, 1)), whichEpisode(series, at(2, 1), true), whichEpisode(series, extra(0)), whichEpisode(series, extra(1, 2))])
      .toEqual(['Season 1, episode 2', 'Season 2 Part 2, episode 1', 'S2 P2 · E1', 'Beach', 'Special, episode 2']);
    expect(whichEpisode(readSeries({ seasons: [{ id: '1', no: 1, episodes: eps(8) }] }), { x: 0, n: 1 })).toBe('Episode 1'); // the only season
    expect([average(series.seasons[0].episodes), average([])]).toEqual([8, null]);
    expect(readSeries({ seasons: [{ id: '1', no: 1, episodes: [[8, 1, 'Episode #1.4', 'tt1']] }] }).seasons[0].episodes[0].title).toBeNull();
    expect(readSeries(undefined)).toEqual({ seasons: [], groups: [], extras: [] });
  });

  it('counts a season from its own first episode, and what came before as seen', () => {
    const item = { id: '3', status: 'watching', progress: 1 };
    const seen = seenTest(series, item);
    expect([seen(at(0, 3)), seen(at(1, 2)), seen(at(2, 1)), seen(at(2, 2))]).toEqual([true, true, true, false]);
    expect(hereOf(series, item)).toBe(at(2, 1));
    expect(hereOf(series, { id: '3', status: 'completed', progress: 2 })).toBeNull();
    expect(hereOf(series, { id: '4', status: 'watching', progress: 2 })).toBeNull(); // no ratings there
  });

  it('a finished season does not give away the next one, and planned ones count nothing', () => {
    const seen = seenTest(series, { id: '1', status: 'completed' }, list(['2', 'plan_to_watch']));
    expect([seen(at(0, 3)), seen(at(1, 1)), seen(at(2, 1))]).toEqual([true, false, false]);
    const none = seenTest(series, { id: '2', status: 'plan_to_watch' });
    expect([none(at(0, 1)), none(at(1, 1)), none(extra(0))]).toEqual([false, false, false]);
    expect(seenTest(series, null)(at(0, 1))).toBe(false);
  });

  it('counts the other entries on the list, also when looking at one that is not on it', () => {
    const seen = seenTest(series, undefined, list(['2', 'completed'], ['3', 'on_hold', 1]));
    expect([seen(at(0, 1)), seen(at(1, 2)), seen(at(2, 1)), seen(at(2, 2))]).toEqual([true, true, true, false]);
  });

  it('says nothing of the seasons with a show that stands beside them', () => {
    const { seasons, extras } = series;
    const beside = { seasons: [...seasons, { id: '9', x: 4, aside: true, episodes: null }], extras };
    expect(seenTest(beside, { id: '9', status: 'completed' })(at(0, 1))).toBe(false);
    expect(seenTest({ seasons: [...seasons, { id: '9', x: 4, episodes: null }], extras }, { id: '9', status: 'completed' })(at(0, 1))).toBe(true);
  });

  it('counts a special by its own entry, or with the season before it', () => {
    const finished = { id: '1', status: 'completed' };
    expect([seenTest(series, finished)(extra(0)), seenTest(series, finished)(extra(1))]).toEqual([true, false]);
    expect(seenTest(series, finished, list(['8', 'plan_to_watch']))(extra(0))).toBe(false);
    expect(seenTest(series, { id: '8', status: 'completed' })(extra(0))).toBe(true);
    expect(seenTest(series, { id: '8', status: 'completed' })(at(0, 1))).toBe(false); // it says nothing of the seasons
    expect(seenTest(series, { id: '1', status: 'watching', progress: 2 })(extra(0))).toBe(false);
  });
});

describe('English names from Jikan (when Kitsu is down)', () => {
  const page = (data, next = false) => new Response(JSON.stringify({ pagination: { has_next_page: next }, data }), { status: 200 });
  it('keeps English titles, skips ones that are only romaji or Japanese, and follows pages', async () => {
    const pages = [
      page([{ mal_id: 1, title: 'Fullmetal Alchemist', title_romanji: 'Hagane no Renkinjutsushi', title_japanese: '鋼の錬金術師' }, { mal_id: 2, title: 'Hajimari no Hi', title_romanji: 'Hajimari no Hi' }], true),
      page([{ mal_id: 3, title: 'City of Heresy', title_romanji: 'Jakyou no Machi' }]),
    ];
    const urls = [];
    const got = await jikanTitles(5114, async (url) => { urls.push(url); return pages.shift(); }, Date.now() + 5000);
    expect([...got]).toEqual([[1, 'Fullmetal Alchemist'], [3, 'City of Heresy']]);
    expect(urls[1]).toContain('page=2');
  });
  it('gives up quietly when Jikan fails', async () => {
    expect((await jikanTitles(1, async () => { throw new Error('down'); }, Date.now() + 5000)).size).toBe(0);
    expect((await jikanTitles(1, async () => new Response('{}', { status: 429 }), Date.now() + 5000)).size).toBe(0);
  });
});

describe('English names from AniList streaming listings', () => {
  it('reads "Episode N - Title" and ignores the rest', async () => {
    const reply = { data: { Page: { media: [{ idMal: 5114, streamingEpisodes: [{ title: 'Episode 1 - Fullmetal Alchemist' }, { title: 'Episode 3 - City of Heresy' }, { title: 'Special' }, { title: 'Episode 4' }] }] } } };
    const got = await anilistTitles([5114], async () => new Response(JSON.stringify(reply), { status: 200 }), Date.now() + 5000);
    expect([...got.get(5114)]).toEqual([[1, 'Fullmetal Alchemist'], [3, 'City of Heresy']]);
  });
  it('gives nothing when AniList fails', async () => {
    expect((await anilistTitles([1], async () => { throw new Error('down'); }, Date.now() + 5000)).size).toBe(0);
  });
});

describe('English names from Kitsu', () => {
  const titles = (n) => ({ en_jp: `Romaji ${n}`, en_us: `English ${n}`, ja_jp: 'x' });
  const kitsuPage = (from, count, total) => new Response(JSON.stringify({ meta: { count: total }, data: Array.from({ length: count }, (_, i) => ({ attributes: { number: from + i, titles: titles(from + i) } })) }), { status: 200 });
  it('reads pages in order, saves the progress, and says when it is finished', async () => {
    const fetchImpl = async (url) => {
      if (url.includes('/mappings')) return new Response(JSON.stringify({ included: [{ id: '12' }] }), { status: 200 });
      const offset = Number(new URL(url).searchParams.get('page[offset]'));
      return kitsuPage(offset + 1, Math.min(20, 30 - offset), 30);
    };
    const first = await kitsuStep(21, {}, fetchImpl, Date.now() + 5000, 1);
    expect(first.state).toMatchObject({ kitsu_id: 12, next_offset: 20, done: false });
    expect(first.titles.get(1)).toBe('English 1');
    const second = await kitsuStep(21, first.state, fetchImpl, Date.now() + 5000, 4);
    expect(second.state.done).toBe(true);
    expect([...second.titles.keys()]).toEqual(Array.from({ length: 10 }, (_, i) => 21 + i));
  });
  it('ignores names that are only the romaji, and is done when Kitsu does not know the show', async () => {
    const romajiOnly = async (url) => (url.includes('/mappings') ? new Response(JSON.stringify({ included: [{ id: '5' }] }), { status: 200 })
      : new Response(JSON.stringify({ meta: { count: 1 }, data: [{ attributes: { number: 1, titles: { en_jp: 'Same', en_us: 'Same' } } }] }), { status: 200 }));
    expect((await kitsuStep(1, {}, romajiOnly, Date.now() + 5000, 1)).titles.size).toBe(0);
    const unknown = async () => new Response(JSON.stringify({ data: [], included: [] }), { status: 200 });
    expect((await kitsuStep(1, {}, unknown, Date.now() + 5000)).state.done).toBe(true);
  });
  it('fails quietly when Kitsu cannot be reached', async () => {
    expect((await kitsuStep(1, {}, async () => { throw new Error('down'); }, Date.now() + 5000)).failed).toBe(true);
  });
});

describe('/api/episodes', () => {
  const env = { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'k' };
  const down = () => null;
  let visitor = 0;
  /** The function with these tables behind it. What is outside the database is down, unless `outside` answers. */
  function serve(tables, outside = down, extra = {}) {
    const saved = [];
    const fetchImpl = async (url, init) => {
      const u = new URL(url);
      if (u.hostname !== 'db.example') return (await outside(u, init)) ?? new Response('{}', { status: 503 });
      const table = u.pathname.split('/').pop();
      if (init?.method) { saved.push([table, JSON.parse(init.body)]); return new Response('', { status: 201 }); }
      if (tables[table] === 'down') return new Response('{}', { status: 500 });
      let rows = tables[table] ?? [];
      for (const key of ['mal_id', 'imdb', 'parent']) {
        const q = u.searchParams.get(key);
        const wanted = q && new Set(q.startsWith('eq.') ? [q.slice(3)] : q.slice(4, -1).split(','));
        if (wanted) rows = rows.filter((r) => wanted.has(String(r[key])));
      }
      const names = u.searchParams.get('keys')?.slice(4, -1).split(',');
      if (names) rows = rows.filter((r) => r.keys?.some((k) => names.includes(k)));
      const at = Number(u.searchParams.get('offset') ?? 0);
      return Response.json(rows.slice(at, at + Math.min(1000, Number(u.searchParams.get('limit') ?? 1000))));
    };
    const ask = async (id, v = 8) => {
      const res = await episodes(new Request(`https://x/api/episodes?id=${id}&v=${v}`, { headers: { 'x-forwarded-for': `10.0.0.${++visitor}` } }), { ...env, ...extra }, fetchImpl);
      return { status: res.status, cache: res.headers.get('cache-control'), body: await res.json() };
    };
    return { ask, saved };
  }
  const now = new Date().toISOString();
  const card = (id, title, n, more = {}) => ({ mal_id: id, st: more.airing ?? 'FINISHED', fetched_at: now, card: { id: String(id), title, altTitles: [], format: 'TV', episodes: n, duration: 24, airing: 'FINISHED', year: 2010 + (id % 10), genres: [], whole: true, seen: true, ...more } });
  const related = (id, ...edges) => ({ mal_id: id, fmt: 'TV', st: 'FINISHED', edges, k: true, fetched_at: now });
  const rows = (sizes) => Object.entries(sizes).flatMap(([s, list]) => list.map((title, i) => ({ parent: 'tt1', season: Number(s), episode: i + 1, imdb: `tt${s}${i + 1}`, title, rating: 8 + i / 10, votes: 100 + i })));
  /** A series of three entries: a season, and a second one in two parts. IMDb has two seasons. */
  const show = () => ({
    mal_imdb: [{ mal_id: 1, imdb: 'tt1', season: 1 }, { mal_id: 2, imdb: 'tt1', season: 2 }, { mal_id: 3, imdb: 'tt1', season: 2 }],
    imdb_series: [{ imdb: 'tt1', title: 'Show', updated_at: '2026-12-14T00:00:00Z' }],
    imdb_episodes: rows({ 1: ['Dawn', 'Noon', 'Dusk'], 2: ['Rain', 'Snow', 'Wind', 'Storm'] }),
    anime_cards: [card(1, 'Show', 3), card(2, 'Show Season 2', 2), card(3, 'Show Season 2 Part 2', 2)],
    anime_graph: [related(1, ['SEQUEL', '2', 'TV']), related(2, ['PREQUEL', '1', 'TV'], ['SEQUEL', '3', 'TV']), related(3, ['PREQUEL', '2', 'TV'])],
    episode_title_state: [1, 2, 3].map((m) => ({ mal_id: m, kitsu_id: m, total: 2, next_offset: 20, done: true })),
  });

  it('gives every season of the series, as MyAnimeList has them', async () => {
    const { body, cache } = await serve(show()).ask(3);
    expect(body).toMatchObject({ found: true, imdb: 'tt1', title: 'Show', updatedAt: '2026-12-14T00:00:00Z', extras: [] });
    expect(body.seasons.map((s) => [s.id, s.no, s.part, s.n, s.episodes.map((e) => e[2])])).toEqual([['1', 1, null, 3, ['Dawn', 'Noon', 'Dusk']], ['2', 2, 1, 2, ['Rain', 'Snow']], ['3', 2, 2, 2, ['Wind', 'Storm']]]);
    expect(body.seasons[2].episodes[1]).toEqual([8.3, 103, 'Storm', 'tt24']);
    expect(body.partial || body.rough).toBeFalsy();
    expect(cache).toBe('public, max-age=3600, s-maxage=21600');
  });

  it('gives a season that is a series of its own on IMDb the episodes it has there', async () => {
    const tables = show();
    tables.mal_imdb.push({ mal_id: 4, imdb: 'tt1', season: 17 }, { mal_id: 5, imdb: 'tt1', season: 17 });
    tables.anime_cards.push(card(4, 'Show: The Last War', 2, { year: 2022 }), card(5, 'Show: The Last War - Peace', 2, { year: 2023 }));
    tables.anime_graph.push(related(4, ['PREQUEL', '3', 'TV'], ['SEQUEL', '5', 'TV']), related(5, ['PREQUEL', '4', 'TV']));
    tables.imdb_series.push({ imdb: 'tt2', title: 'Show: The Last War', year: 2022, until: null, keys: ['showlastwar'] });
    tables.imdb_episodes.push(...[['Fire', 1], ['Ash', 2]].map(([title, episode]) => ({ parent: 'tt2', season: 1, episode, imdb: `tt9${episode}`, title, rating: 9, votes: 50 })), ...[['Seed', 1], ['Leaf', 2]].map(([title, episode]) => ({ parent: 'tt2', season: 2, episode, imdb: `tt8${episode}`, title, rating: 9.5, votes: 40 })));
    const { body, cache } = await serve(tables).ask(5);
    expect(body).toMatchObject({ found: true, imdb: 'tt1', title: 'Show' });
    expect(body.seasons.map((s) => [s.id, s.no, s.part, s.name, s.also, s.episodes.map((e) => e[2])])).toEqual([
      ['1', 1, null, null, null, ['Dawn', 'Noon', 'Dusk']], ['2', 2, 1, null, null, ['Rain', 'Snow']], ['3', 2, 2, null, null, ['Wind', 'Storm']],
      ['4', 3, null, 'The Last War', null, ['Fire', 'Ash']], ['5', 4, null, 'The Last War - Peace', null, ['Seed', 'Leaf']],
    ]);
    expect(cache).toContain('s-maxage=21600');
  });

  it('finds a show nobody linked by its very name', async () => {
    const tables = { imdb_series: [{ imdb: 'tt7', title: 'Lonely Show', year: 2017, until: 2017, keys: ['lonelyshow'], updated_at: now }], imdb_episodes: rows({ 1: ['One', 'Two'] }).map((r) => ({ ...r, parent: 'tt7' })), anime_cards: [card(7, 'Lonely Show', 2), card(8, 'Lonely Show!', 2, { year: 2024 }), card(9, 'Lonely Show', 2, { format: 'MOVIE', year: 2017 })] };
    const { ask } = serve(tables);
    expect((await ask(7)).body).toMatchObject({ found: true, imdb: 'tt7', title: 'Lonely Show', seasons: [{ id: '7', no: 1, episodes: [[8, 100, 'One', 'tt11'], [8.1, 101, 'Two', 'tt12']] }] });
    expect((await ask(8)).body).toEqual({ found: false }); // years later: another one
    expect((await ask(9)).body).toEqual({ found: false });
  });

  it('gives a page that was open before the update the answer it understands', async () => {
    const { body } = await serve(show()).ask(3, 6);
    expect(body.episodes.map((e) => [e[0], e[1], e[4]])).toEqual([[1, 1, 'Dawn'], [1, 2, 'Noon'], [1, 3, 'Dusk'], [2, 1, 'Rain'], [2, 2, 'Snow'], [2, 3, 'Wind'], [2, 4, 'Storm']]);
    expect(body).toMatchObject({ found: true, season: 2, parts: [[1, 1, 0, null, 1], [2, 2, 0, 2, 2], [3, 2, 2, null, 2]] });
  });

  it('says when a show is not linked, and refuses a bad id', async () => {
    expect((await serve({}).ask(1)).body).toEqual({ found: false });
    expect((await serve({}).ask('abc')).status).toBe(400);
    expect((await episodes(new Request('https://x/api/episodes?id=1'), {}, down)).status).toBe(503);
    expect((await serve({ mal_imdb: 'down' }).ask(1)).status).toBe(502);
  });

  it('shows a special with the series it belongs to, though nobody linked it', async () => {
    const tables = show();
    tables.imdb_episodes.push({ parent: 'tt1', season: 1, episode: 4, imdb: 'tt14', title: 'OVA: The Hot Spring Trip', rating: 7, votes: 9 });
    tables.anime_cards.push(card(9, 'Show: The Hot Spring Trip', 1, { format: 'OVA' }), card(10, 'Another Show', 1, { format: 'OVA' }));
    tables.anime_graph.push(related(9, ['PARENT', '1', 'TV']), related(10, ['PARENT', '1', 'TV']));
    tables.anime_graph[0].edges.push(['SIDE_STORY', '9', 'OVA'], ['SIDE_STORY', '10', 'OVA']);
    const { ask } = serve(tables);
    const { body } = await ask(9);
    expect(body.seasons.map((s) => s.episodes.length)).toEqual([3, 2, 2]);
    expect(body.extras).toEqual([{ id: '9', title: 'Show: The Hot Spring Trip', name: 'The Hot Spring Trip', after: 0, episodes: [[7, 9, 'OVA: The Hot Spring Trip', 'tt14']] }]);
    expect((await ask(10)).body).toEqual({ found: false }); // IMDb does not have that one
  });

  it('leaves a season all its episodes where IMDb counts a recap among them', async () => {
    const names = Array.from({ length: 13 }, (_, i) => (i === 6 ? 'Mash and the Mysterious Letter' : `Mash and Trial ${i + 1}`));
    const { ask } = serve({
      mal_imdb: [{ mal_id: 1, imdb: 'tt1', season: 1 }],
      imdb_series: [{ imdb: 'tt1', title: 'Mashle', updated_at: now }],
      imdb_episodes: rows({ 1: names }),
      anime_cards: [card(1, 'Mashle', 12, { year: 2023 }), card(9, 'Mashle: Mash and the Mysterious Letter', 1, { format: 'SPECIAL', year: 2023 })],
      anime_graph: [related(1, ['SUMMARY', '9', 'SPECIAL']), related(9, ['PARENT', '1', 'TV'])], // each side has its own word for it
    });
    for (const id of [1, 9]) {
      const { body } = await ask(id);
      expect(body.seasons.map((x) => [x.id, x.episodes.map((e) => e[2])])).toEqual([['1', names.filter((_, i) => i !== 6)]]);
      expect(body.extras.map((x) => [x.id, x.episodes.map((e) => e[2])])).toEqual([['9', [names[6]]]]);
    }
  });

  it('keeps a sequel with its series where a special of another version leads into it (Steins;Gate 0)', async () => {
    const { ask } = serve({
      mal_imdb: [{ mal_id: 1, imdb: 'tt1', season: 1 }, { mal_id: 3, imdb: 'tt3', season: 1 }],
      imdb_series: [{ imdb: 'tt1', title: 'Gate', updated_at: now }, { imdb: 'tt3', title: 'Gate 0', year: 2018, until: 2018, keys: ['gate0'], updated_at: now }],
      imdb_episodes: [...rows({ 1: ['One', 'Two', 'Three', 'Four'] }), ...['Zero A', 'Zero B', 'Zero C', 'Zero D'].map((title, i) => ({ parent: 'tt3', season: 1, episode: i + 1, imdb: `tt3${i}`, title, rating: 9, votes: 9, year: 2018 }))],
      anime_cards: [card(1, 'Gate', 4, { year: 2011 }), card(2, 'Gate 0: Divide by Zero', 1, { format: 'OVA', year: 2015 }), card(3, 'Gate 0', 4, { year: 2018 })],
      anime_graph: [related(1, ['ALTERNATIVE', '2', 'OVA']), { ...related(2, ['ALTERNATIVE', '1', 'TV'], ['SEQUEL', '3', 'TV']), fmt: 'OVA' }, related(3, ['PREQUEL', '2', 'OVA'], ['PREQUEL', '1', 'TV'])],
    });
    for (const id of [1, 2, 3]) {
      const { body } = await ask(id);
      expect(body.imdb).toBe('tt1');
      expect(body.seasons.map((x) => [x.id, x.episodes?.length])).toEqual([['1', 4], ['3', 4]]);
      expect(body.extras.map((x) => [x.id, x.of, x.episodes.length])).toEqual([['2', '3', 1]]);
    }
  });

  /** The three entries, a sequel and a special that nobody linked, and IMDb's series with these names: [id, name, year, episodes]. */
  const more = (...series) => {
    const tables = show();
    tables.anime_cards = [card(1, 'Show', 3, { year: 2011 }), card(2, 'Show Season 2', 2, { year: 2012 }), card(3, 'Show Season 2 Part 2', 2, { year: 2013 })];
    tables.anime_cards.push(card(4, 'Show: The Last War', 7, { year: 2016 }), card(5, 'Show: Beach Days', 2, { format: 'SPECIAL', year: 2012 }));
    tables.anime_graph[2].edges.push(['SEQUEL', '4', 'TV']);
    tables.anime_graph[1].edges.push(['SIDE_STORY', '5', 'SPECIAL']);
    tables.anime_graph.push(related(4, ['PREQUEL', '3', 'TV']), related(5, ['PARENT', '2', 'TV']));
    for (const [imdb, name, year, n, rating = 9] of series) {
      tables.imdb_series.push({ imdb, title: name, year, until: year, keys: [nameKey(name)] });
      tables.imdb_episodes.push(...Array.from({ length: n }, (_, i) => ({ parent: imdb, season: 1, episode: i + 1, imdb: `${imdb}${i + 1}`, title: `${name} ${i + 1}`, rating, votes: 50, year })));
    }
    return tables;
  };

  it('has the sequels and specials nobody linked too, with the episodes of a title of their own', async () => {
    const { ask } = serve(more(['tt5', 'Show: Beach Days', 2012, 2], ['tt4', 'Show: The Last War', 2016, 7]));
    for (const id of [1, 4, 5]) { // the same from wherever it is opened
      const { body } = await ask(id);
      expect(body).toMatchObject({ imdb: 'tt1', title: 'Show' });
      expect(body.seasons.map((s) => [s.id, s.no, s.name, s.episodes.length, s.from?.imdb])).toEqual([['1', 1, null, 3, undefined], ['2', 2, null, 2, undefined], ['3', 2, null, 2, undefined], ['4', 3, 'The Last War', 7, 'tt4']]);
      expect(body.extras.map((e) => [e.id, e.name, e.after, e.episodes.length, e.from])).toEqual([['5', 'Beach Days', 1, 2, { imdb: 'tt5', title: 'Show: Beach Days' }]]);
    }
  });

  it('has a line for a season without ratings, and none for a special or a short', async () => {
    const tables = more(['tt4', 'Show: The Last War', 2016, 7, null]);
    const { ask } = serve(tables);
    const { body } = await ask(1);
    expect(body.seasons.map((s) => [s.id, s.no, s.n, s.episodes?.length ?? null])).toEqual([['1', 1, 3, 3], ['2', 2, 2, 2], ['3', 2, 2, 2], ['4', 3, 7, null]]);
    expect(body.extras).toEqual([]);
    expect((await ask(5)).body).toEqual({ found: false }); // the special itself
    // A linked one is told of when it is the open show: beside the seasons, as none of them.
    tables.mal_imdb.push({ mal_id: 5, imdb: 'tt1', season: 0 });
    expect((await ask(5)).body.seasons.at(-1)).toMatchObject({ id: '5', no: null, name: 'Beach Days', aside: true, episodes: null });
    expect((await ask(1)).body.seasons).toHaveLength(4);
  });

  it('has nothing to show where IMDb rates none of it', async () => {
    const tables = show();
    tables.imdb_episodes = tables.imdb_episodes.map((r) => ({ ...r, rating: null, votes: null }));
    expect((await serve(tables).ask(1)).body).toEqual({ found: false });
  });

  it('puts a show together that IMDb has as two series of one name', async () => {
    const list = (imdb, season, n, year) => Array.from({ length: n }, (_, i) => ({ parent: imdb, season, episode: i + 1, imdb: `${imdb}:${i + 1}`, title: `${imdb} ${i + 1}`, rating: 8, votes: 50, year }));
    const tables = {
      mal_imdb: [{ mal_id: 210, imdb: 'tt1', season: 1 }], anime_cards: [card(210, 'Ranma', 30, { year: 1989 })],
      imdb_series: [{ imdb: 'tt1', title: 'Ranma', year: 1989, until: 1992, keys: ['ranma'] }, { imdb: 'tt2', title: 'Ranma', year: 1989, until: 1989, keys: ['ranma'] }],
      imdb_episodes: [...list('tt1', 1, 22, 1990), ...list('tt2', 1, 8, 1989)],
    };
    const { body } = await serve(tables).ask(210);
    expect(body.seasons).toHaveLength(1);
    expect(body.seasons[0].episodes.map((e) => e[3])).toEqual([...list('tt2', 1, 8), ...list('tt1', 1, 22)].map((r) => r.imdb));
    // The link list only has the OVAs that follow it, with the shorter one: it is a series of its own all the same.
    const lost = { ...tables, mal_imdb: [{ mal_id: 1007, imdb: 'tt2', season: 0 }], anime_graph: [related(210, ['SEQUEL', '1007', 'OVA']), related(1007, ['PREQUEL', '210', 'TV'])] };
    lost.anime_cards = [...tables.anime_cards, card(1007, 'Ranma: Desperately Seeking Shampoo', 6, { format: 'OVA', year: 1993 })];
    const again = (await serve(lost).ask(210)).body;
    expect(again).toMatchObject({ imdb: 'tt1', title: 'Ranma', seasons: [{ id: '210', part: null }], extras: [] });
    expect(again.seasons[0].episodes).toEqual(body.seasons[0].episodes);
  });

  it('goes by the number in the title where nobody linked any of a series', async () => {
    const tables = {
      imdb_series: [{ imdb: 'tt7', title: 'Quiet Days', year: 2017, until: 2021, keys: ['quietdays'] }],
      imdb_episodes: [1, 2].flatMap((s) => rows({ [s]: ['a', 'b', 'c', 'd'].map((x) => `${x}${s} long`) })).map((r) => ({ ...r, parent: 'tt7' })),
      anime_cards: [card(7, 'Quiet Days', 4, { year: 2017 }), card(8, 'Quiet Days 2', 4, { year: 2018, altTitles: ['Quiet Days'] })],
    };
    expect((await serve(tables).ask(8)).body.seasons.map((s) => [s.id, s.no, s.episodes[0][2]])).toEqual([['8', 2, 'a2 long']]);
    // Related, both have their own.
    tables.anime_graph = [related(7, ['SEQUEL', '8', 'TV']), related(8, ['PREQUEL', '7', 'TV'])];
    for (const id of [7, 8]) expect((await serve(tables).ask(id)).body.seasons.map((s) => [s.id, s.no, s.episodes[0][2]])).toEqual([['7', 1, 'a1 long'], ['8', 2, 'a2 long']]);
  });

  it('finds a season the link list misses', async () => {
    const tables = show();
    tables.mal_imdb.pop();
    tables.imdb_episodes = rows({ 1: ['Dawn', 'Noon', 'Dusk'], 2: ['Rain', 'Snow', 'Wind', 'Storm', 'Hail', 'Fog', 'Sun', 'Frost'] });
    tables.anime_cards = [card(1, 'Show', 3), card(2, 'Show Season 2', 4), card(3, 'Show Season 2 Part 2', 4)];
    const { body } = await serve(tables).ask(1);
    expect(body.seasons.map((s) => [s.id, s.no, s.part, s.episodes.map((e) => e[2])])).toEqual([['1', 1, null, ['Dawn', 'Noon', 'Dusk']], ['2', 2, 1, ['Rain', 'Snow', 'Wind', 'Storm']], ['3', 2, 2, ['Hail', 'Fog', 'Sun', 'Frost']]]);
  });

  it('gives an episode its own name, never one of another season', async () => {
    const tables = show();
    const titles = (id, ...list) => list.map((title, i) => ({ mal_id: id, episode: i + 1, title }));
    tables.imdb_episodes[1].title = 'Hiru'; // only romaji there
    tables.imdb_episodes[2].title = 'Episode #1.3';
    // The second season has the names of the first (this was on every season of Attack on Titan), and the third a better one.
    tables.episode_titles = [...titles(1, 'Dawn', 'High Noon', 'At Dusk'), ...titles(2, 'Dawn', 'High Noon'), ...titles(3, 'Winds', 'Dusk Again')];
    const { body } = await serve(tables).ask(1);
    expect(body.seasons.map((s) => s.episodes.map((e) => e[2]))).toEqual([['Dawn', 'High Noon', 'At Dusk'], ['Rain', 'Snow'], ['Winds', 'Dusk Again']]);
  });

  it('shows the episodes that have aired of a season on air', async () => {
    const tables = show();
    tables.anime_cards[2] = card(3, 'Show Season 2 Part 2', 12, { airing: 'RELEASING' });
    const anilist = (u, init) => (u.hostname === 'graphql.anilist.co' && !init.body.includes('streamingEpisodes')
      ? Response.json({ data: { Page: { media: [{ idMal: 3, status: 'RELEASING', episodes: 12, nextAiringEpisode: { episode: 4 } }] } } }) : null);
    const { body } = await serve(tables, anilist).ask(3);
    expect(body.seasons[2]).toMatchObject({ n: 3, open: true });
    expect(body.seasons[2].episodes.map((e) => e[0])).toEqual([8.2, 8.3, null]);
    // AniList cannot be reached: as far as IMDb has them, and asked again soon.
    const later = await serve(tables).ask(3);
    expect(later.body.seasons[2].episodes).toHaveLength(2);
    expect(later.body.rough).toBe(true);
    expect(later.cache).toBe('public, max-age=300, s-maxage=300');
  });

  it('reads every page of a long series, and counts an episode listed twice once', async () => {
    const all = Array.from({ length: 2300 }, (_, i) => ({ parent: 'tt1', season: 1, episode: i + 1, imdb: `t${i}`, title: `Tale ${i + 1}`, rating: 8, votes: 5 }));
    const twice = { ...all[3], season: 2, episode: 1, rating: 7, votes: 1 }; // an old number of it
    const { body } = await serve({ mal_imdb: [{ mal_id: 21, imdb: 'tt1', season: null }], imdb_series: [{ imdb: 'tt1', title: 'Long' }], imdb_episodes: [...all, twice], anime_cards: [card(21, 'Long', 2300)] }).ask(21);
    expect(body.seasons).toHaveLength(1);
    expect(body.seasons[0].episodes).toHaveLength(2300);
    expect(body.extras).toEqual([]);
  });

  it('keeps asking while English names are still being read, and saves how far it is', async () => {
    const tables = { ...show(), episode_title_state: [], episode_titles: [{ mal_id: 1, episode: 1, title: 'Saved Dawn' }] };
    const page = (n) => ({ attributes: { number: n, titles: { en_us: `English ${n}`, en_jp: 'x' } } });
    const kitsu = (u) => (u.hostname === 'kitsu.io' ? Response.json({ included: [{ id: '12' }], meta: { count: 1000000 }, data: Array.from({ length: 20 }, (_, i) => page(i + 2)) }) : null);
    const { ask, saved } = serve(tables, kitsu);
    const { body, cache } = await ask(1);
    expect(body.partial).toBe(true);
    expect(cache).toBe('no-store');
    expect(body.seasons[0].episodes.map((e) => e[2])).toEqual(['Saved Dawn', 'English 2', 'English 3']);
    expect(saved.some(([table]) => table === 'episode_title_state')).toBe(true);
  });

  it('goes by MyAnimeList where AniList does not know a show', async () => {
    const tables = show();
    tables.anime_cards.pop();
    const mal = (u) => (u.hostname === 'api.myanimelist.net' ? Response.json({ id: 3, title: 'Show Season 2 Part 2', num_episodes: 2, media_type: 'tv', status: 'finished_airing', start_date: '2013-04-02' }) : null);
    const { body } = await serve(tables, mal, { MAL_CLIENT_ID: 'x' }).ask(1);
    expect(body.seasons.map((s) => [s.id, s.episodes.length])).toEqual([['1', 3], ['2', 2], ['3', 2]]);
    expect(body.rough).toBeUndefined();
  });

  it('counts aired episodes of an airing show', async () => {
    const reply = { data: { Page: { media: [{ idMal: 1, status: 'RELEASING', episodes: 24, nextAiringEpisode: { episode: 6 } }, { idMal: 3, status: 'FINISHED', episodes: 12 }] } } };
    const got = await airedCounts([1, 2, 3], async () => Response.json(reply));
    expect([...got]).toEqual([[1, { n: 5, airing: 'RELEASING' }], [3, { n: 12, airing: 'FINISHED' }]]);
    expect((await airedCounts([1], async () => { throw new Error('down'); })).size).toBe(0);
  });
});
