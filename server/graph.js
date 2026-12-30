// Our own copy of how anime relate, filled as the app is used, so AniList and Kitsu are asked once, not by every visitor
// every time. Two small tables (server-only, row-level security on, written only here):
//   anime_graph: per MyAnimeList id, its format and its links (AniList's with Kitsu's merged in)
//   anime_cards: per MyAnimeList id, the small card lists and series views need (no synopsis, tags or trailer)
// Nothing here touches MyAnimeList: logging in, the list and the writes to it are other files.
//
// GET /api/anime?graph=ID,ID,...    (50 at most) -> { g: { id: { f, e, k } }, missing: [ids] }
// GET /api/anime?related=ID,ID,...  (10 at most) -> { r: [{ id, relations: [{ type, show }] }], missing: [ids] }
// GET /api/anime?cards=ID,ID,...    (100 at most) -> { c: { id: card }, missing: [ids] }
// GET /api/anime?story=ID           -> { g: { id: { f, e } }, c: { id: card }, missing: [ids] }: a show with everything its
//   story leads to, in one answer (see src/lib/family.js)
// `missing`: not answered this time (limits, or the sources were down); the browser then asks AniList itself.
import { json, shared } from './http.js';
import { MAX_IDS, kitsuLinks } from './links.js';
import { malFacts } from './malFacts.js';
import { CARD_FIELDS, countedCard, maybeSplit, mendSplit, toCard } from '../shared/animeCard.js';

const ANILIST = 'https://graphql.anilist.co';
const DAY = 24 * 3600 * 1000;
export const MAX_GRAPH = 50;
export const MAX_RELATED = 10;
export const MAX_CARDS = 100;
const MAX_EDGES = 60;
const MAX_STORY = 160; // shows of one story whose links are followed
const MAX_STORY_CARDS = 260;
const SKIP_TYPES = new Set(['CHARACTER', 'OTHER']); // shared characters and "other": noise for series and sequels
const ID = /^\d{1,8}$/;

// How long a row is trusted. Airing and announced shows change, finished ones rarely; unknown ids are asked again in a week.
export const graphTtl = (row) => (!row.st ? 7 * DAY : row.st === 'FINISHED' ? 14 * DAY : 2 * DAY);
export const cardTtl = (row) => (row.st === 'FINISHED' ? 60 * DAY : 2 * DAY);
const isFresh = (row, ttl, now) => now - Date.parse(row.fetched_at) < ttl(row);

const NEAR = `query($ids:[Int]){Page(perPage:50){media(idMal_in:$ids,type:ANIME){${CARD_FIELDS} relations{edges{relationType node{type ${CARD_FIELDS} relations{edges{relationType node{type idMal format}}}}}}}}}`;
const CARDS = `query($ids:[Int]){Page(perPage:50){media(idMal_in:$ids,type:ANIME){${CARD_FIELDS} relations{edges{relationType node{type idMal}}}}}}`;

// A card kept before parts were looked at ("… Special 1" for a two-episode show): read once more.
const maybePart = (card) => !card.whole && !card.seen && /\b1$/.test(card.title);
const cardEntry = (m, card) => ({ st: m.status ?? null, card: maybePart(card) ? { ...card, seen: true } : card, split: maybeSplit(m) });

const edgesOf = (m) => (m.relations?.edges ?? [])
  .filter((e) => e.node?.type === 'ANIME' && e.node.idMal && !SKIP_TYPES.has(e.relationType) && typeof e.relationType === 'string')
  .slice(0, MAX_EDGES).map((e) => [e.relationType, String(e.node.idMal), e.node.format ?? null]);

/** AniList's answer -> { rows: Map id -> graph row, cards: Map id -> { st, card }, asked: ids answered }. */
export function readAniList(media, asked) {
  const rows = new Map();
  const cards = new Map();
  const answered = new Set();
  const card = (m) => { const c = toCard(m); if (c && !cards.has(c.id)) cards.set(c.id, cardEntry(m, c)); return c; };
  for (const m of media) {
    const c = card(m);
    if (!c || !asked.has(c.id)) continue;
    answered.add(c.id);
    rows.set(c.id, { fmt: m.format ?? null, st: m.status ?? null, edges: edgesOf(m), k: false });
  }
  for (const m of media) {
    for (const e of m.relations?.edges ?? []) {
      const n = e.node;
      if (n?.type !== 'ANIME' || !n.idMal) continue;
      const c = card(n);
      const nested = edgesOf(n);
      // A show with no links of its own in this answer may just be cut off by AniList's depth: only a show whose
      // links we can see is recorded as a graph row. The others are asked for properly when they are looked up.
      if (c && !rows.has(c.id) && nested.length) rows.set(c.id, { fmt: n.format ?? null, st: n.status ?? null, edges: nested, k: false });
    }
  }
  return { rows, cards, answered };
}

/** Edges of both sources, one entry per type and show. */
export function mergeEdges(a, b) {
  const seen = new Map();
  for (const e of [...a, ...b]) if (!seen.has(`${e[0]}:${e[1]}`)) seen.set(`${e[0]}:${e[1]}`, e);
  return [...seen.values()].slice(0, MAX_EDGES);
}

// Best effort, per server instance: lookups one visitor may start in a minute, and all together, for each source.
// AniList itself allows 90 a minute from one address, so its total stays below that.
const LIMITS = { anilist: [40, 80], kitsu: [80, 400] };
const started = { anilist: new Map(), kitsu: new Map() };
export function allowFetch(who, source = 'anilist', now = Date.now()) {
  const map = started[source];
  const [perVisitor, all] = LIMITS[source];
  for (const [key, times] of map) {
    const recent = times.filter((t) => now - t < 60000);
    if (recent.length) map.set(key, recent); else map.delete(key);
  }
  const mine = map.get(who) ?? [];
  const everyone = [...map.values()].reduce((n, t) => n + t.length, 0);
  if (mine.length >= perVisitor || everyone >= all) return false;
  map.set(who, [...mine, now]);
  return true;
}
export const forgetStarted = () => { started.anilist.clear(); started.kitsu.clear(); };

function database(env, fetchImpl) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
  const base = `${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1`;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const headers = { apikey: key, authorization: `Bearer ${key}` };
  return {
    async read(table, ids, select) {
      if (!ids.length) return [];
      const res = await fetchImpl(`${base}/${table}?mal_id=in.(${ids.join(',')})&select=${select}`, { headers, signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(String(res.status));
      return res.json();
    },
    async write(table, rows) {
      if (!rows.length) return;
      for (let i = 0; i < rows.length; i += 200) {
        await fetchImpl(`${base}/${table}?on_conflict=mal_id`, {
          method: 'POST', headers: { ...headers, 'content-type': 'application/json', prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify(rows.slice(i, i + 200)), signal: AbortSignal.timeout(5000),
        }).catch(() => {}); // it is asked for again next time
      }
    },
    // Old rows nobody refreshed in half a year are removed now and then, so the tables stay small.
    async prune() {
      const cutoff = new Date(Date.now() - 180 * DAY).toISOString();
      for (const table of ['anime_graph', 'anime_cards']) {
        await fetchImpl(`${base}/${table}?fetched_at=lt.${cutoff}`, { method: 'DELETE', headers: { ...headers, prefer: 'return=minimal' }, signal: AbortSignal.timeout(5000) }).catch(() => {});
      }
    },
  };
}

async function askAniList(query, ids, fetchImpl, until) {
  const res = await fetchImpl(ANILIST, {
    method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ query, variables: { ids: ids.map(Number) } }), signal: AbortSignal.timeout(Math.max(1000, Math.min(7000, until - Date.now()))),
  });
  if (!res.ok) throw new Error(String(res.status));
  const media = (await res.json())?.data?.Page?.media;
  if (!Array.isArray(media)) throw new Error('shape');
  return media;
}

/**
 * Graph rows for `ids`: Map id -> { f, e, k }, plus the ids not answered. Fresh rows come from the database;
 * the rest from AniList (and Kitsu), which are then saved. A stale row is better than none when the sources fail.
 */
export async function graphFor(ids, ctx) {
  const { db, fetchImpl, until, who, cards } = ctx;
  const now = Date.now();
  const out = new Map();
  const have = new Map();
  if (db) {
    try { for (const row of await db.read('anime_graph', ids, 'mal_id,fmt,st,edges,k,fetched_at')) have.set(String(row.mal_id), row); } catch { /* straight to the sources */ }
  }
  const answer = (id, row) => out.set(id, { f: row.fmt ?? null, e: row.edges, k: !!row.k });
  const need = ids.filter((id) => !have.has(id) || !isFresh(have.get(id), graphTtl, now));
  const needK = ids.filter((id) => have.has(id) && !need.includes(id) && !have.get(id).k);
  for (const id of ids) if (have.has(id) && !need.includes(id)) answer(id, have.get(id));

  const writes = [];
  const store = (id, row) => writes.push({ mal_id: Number(id), fmt: row.fmt, st: row.st, edges: row.edges, k: row.k, fetched_at: new Date().toISOString() });
  const save = (id, row) => { answer(id, row); store(id, row); };
  const lookups = [...need];
  if (lookups.length && allowFetch(who, 'anilist')) {
    try {
      const media = await askAniList(NEAR, lookups, fetchImpl, until);
      const { rows, cards: found, answered } = readAniList(media, new Set(lookups));
      for (const [id, c] of found) cards.set(id, c);
      // Kitsu's links for the shows asked about, merged in: one batch, within the time left. The others have their turn next time.
      let kitsu = new Map();
      if (allowFetch(who, 'kitsu')) { try { kitsu = await kitsuLinks(lookups.filter((id) => answered.has(id)).slice(0, MAX_IDS), fetchImpl, until); } catch { /* AniList alone is still good; asked again next time */ } }
      for (const [id, row] of rows) {
        if (!lookups.includes(id)) { store(id, row); continue; } // a neighbour seen on the way: kept, not part of the answer
        const theirs = kitsu.get(id);
        save(id, { ...row, edges: theirs ? mergeEdges(row.edges, theirs) : row.edges, k: !!theirs });
      }
      // AniList does not know these: remembered as alone, so they are not asked about every time.
      for (const id of lookups) if (!answered.has(id) && !out.has(id)) save(id, { fmt: null, st: null, edges: [], k: true });
    } catch { /* stale rows below, or missing */ }
  }
  for (const id of lookups) if (!out.has(id) && have.has(id)) answer(id, have.get(id)); // stale beats nothing
  // Rows whose Kitsu links were never added (Kitsu was down, or they came as a neighbour).
  const later = needK.filter((id) => out.has(id) && !out.get(id).k);
  if (later.length && allowFetch(who, 'kitsu')) {
    try {
      const kitsu = await kitsuLinks(later.slice(0, MAX_IDS), fetchImpl, until);
      for (const [id, theirs] of kitsu) {
        const row = have.get(id);
        if (row) save(id, { fmt: row.fmt, st: row.st, edges: mergeEdges(row.edges, theirs), k: true });
      }
    } catch { /* asked again next time */ }
  }
  if (db) {
    await db.write('anime_graph', writes);
    if (Math.random() < 0.01) await db.prune();
  }
  return { records: out, missing: ids.filter((id) => !out.has(id)), writes };
}

/** Cards of shows AniList has in parts get MyAnimeList's name and episode count. */
async function mendCards({ cards, env, fetchImpl, until }) {
  const parts = [...cards].filter(([, c]) => c.split).slice(0, 10);
  if (!env?.MAL_CLIENT_ID) return;
  await Promise.all(parts.map(async ([id, c]) => {
    const { facts } = await malFacts(id, env, fetchImpl, Math.max(500, Math.min(3000, until - Date.now()))).catch(() => ({}));
    if (facts) { c.card = countedCard(mendSplit(c.card, facts), facts); c.split = false; }
  }));
}

const COMPARED = 12; // shows compared with MyAnimeList per request; the rest have their turn on a later visit
/** The two sites count some shows differently: MyAnimeList's count is the one used. Finished shows are compared once. */
export async function countCards(found, ctx) {
  const { db, env, fetchImpl, until, cards, rows } = ctx;
  if (!env.MAL_CLIENT_ID) return;
  const due = [...found].filter(([, c]) => c.airing === 'FINISHED' && !c.whole).slice(0, COMPARED - (ctx.compared ?? 0));
  ctx.compared = (ctx.compared ?? 0) + due.length;
  const kept = [];
  await Promise.all(due.map(async ([id, card]) => {
    const { facts } = await malFacts(id, env, fetchImpl, Math.max(500, Math.min(2500, until - Date.now()))).catch(() => ({}));
    if (!facts) return;
    const counted = countedCard(card, facts);
    found.set(id, counted);
    if (cards.has(id)) cards.get(id).card = counted; // saved with the others read just now
    else if (rows.has(id)) kept.push({ ...rows.get(id), card: counted });
  }));
  if (db) await db.write('anime_cards', kept);
}

/** Cards for `ids` (Map id -> card): fresh from the database, the rest from AniList and then saved. */
export async function cardsFor(ids, ctx) {
  const { db, fetchImpl, until, who, cards } = ctx;
  const now = Date.now();
  const out = new Map();
  const unknown = [];
  for (const id of ids) {
    const mem = cards.get(id);
    if (mem) out.set(id, mem.card); else unknown.push(id);
  }
  const stale = new Map();
  if (db && unknown.length) {
    try {
      for (const row of await db.read('anime_cards', unknown, 'mal_id,st,card,fetched_at')) {
        if (isFresh(row, cardTtl, now) && 'duration' in row.card && !maybePart(row.card)) { out.set(String(row.mal_id), row.card); ctx.rows.set(String(row.mal_id), row); } else stale.set(String(row.mal_id), row.card);
      }
    } catch { /* straight to AniList */ }
  }
  const fetchIds = unknown.filter((id) => !out.has(id));
  for (let i = 0; i < fetchIds.length && Date.now() < until; i += 50) {
    const batch = fetchIds.slice(i, i + 50);
    if (!allowFetch(who, 'anilist')) break;
    try {
      for (const m of await askAniList(CARDS, batch, fetchImpl, until)) {
        const card = toCard(m);
        if (card) { out.set(card.id, card); cards.set(card.id, cardEntry(m, card)); }
      }
    } catch { break; }
  }
  await mendCards(ctx);
  for (const id of out.keys()) if (cards.has(id)) out.set(id, cards.get(id).card);
  for (const id of fetchIds) if (!out.has(id) && stale.has(id)) out.set(id, stale.get(id));
  return out; // what was read from AniList is in `cards` and saved by the caller
}

const CHAIN = new Set(['SEQUEL', 'PREQUEL']);
const BRANCH = new Set(['ALTERNATIVE', 'SPIN_OFF', 'PARENT']);
const SHORT = new Set(['OVA', 'SPECIAL']);
/**
 * Everything one show's story leads to: its sequels and prequels all the way, and the other versions, spin-offs and
 * parent series that hang off them with their own sequels and prequels. What is optional and what is not is decided in
 * the browser (src/lib/franchise.js). { records, missing }
 */
export async function storyFor(root, ctx) {
  const records = new Map();
  const missing = new Set();
  const main = new Set([root]); // part of the story itself: what hangs off these is followed too
  const seen = new Set([root]);
  let level = [root];
  for (let round = 0; level.length && round < 14; round++) {
    const ask = level.filter((id) => !records.has(id) && !missing.has(id));
    for (let i = 0; i < ask.length; i += MAX_GRAPH) {
      const got = await graphFor(ask.slice(i, i + MAX_GRAPH), ctx);
      for (const [id, rec] of got.records) records.set(id, rec);
      for (const id of got.missing) missing.add(id);
    }
    const next = new Set();
    for (const id of level) {
      const rec = records.get(id);
      const add = (other, isMain) => {
        if (isMain && !main.has(other)) { main.add(other); next.add(other); }
        if (!seen.has(other)) { if (seen.size >= MAX_STORY) return; seen.add(other); next.add(other); }
      };
      for (const [type, other, format] of rec?.e ?? []) {
        if (CHAIN.has(type)) add(other, main.has(id));
        // Another version that is a special or OVA can carry the story on (Steins;Gate 0).
        else if (BRANCH.has(type) && main.has(id)) add(other, (type === 'ALTERNATIVE' && (SHORT.has(rec.f) || SHORT.has(format))) || (type === 'PARENT' && id === root));
      }
    }
    level = [...next];
    if (level.length && Date.now() > ctx.until - 3000) { level.filter((id) => !records.has(id)).forEach((id) => missing.add(id)); break; }
  }
  return { records, missing: [...missing] };
}

const parse = (params, name, max) => {
  const ids = [...new Set((params.get(name) ?? '').split(',').filter(Boolean))];
  return ids.length && ids.length <= max && ids.every((id) => ID.test(id)) ? ids : null;
};

/** Cards read from AniList during this request (centres, neighbours and looked-up ones) are kept. */
export async function saveCards(ctx) {
  if (!ctx.db) return;
  await mendCards(ctx);
  // One still unchecked (MyAnimeList did not answer) is not kept: it is asked for again.
  const rows = [...ctx.cards].filter(([, c]) => !c.split || !ctx.env.MAL_CLIENT_ID).map(([id, c]) => ({ mal_id: Number(id), st: c.st, card: c.card, fetched_at: new Date().toISOString() }));
  await ctx.db.write('anime_cards', rows);
}

/** What the lookups above share during one request; `until` is when it has to be done. */
export function lookups(request, env, fetchImpl, until) {
  const who = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim().slice(0, 64) || 'unknown';
  return { env, db: database(env, fetchImpl), fetchImpl, until, who, cards: new Map(), rows: new Map() };
}

export async function graph(request, env, fetchImpl = fetch) {
  const params = new URL(request.url).searchParams;
  const related = params.has('related');
  const wantCards = params.has('cards');
  const story = params.has('story');
  const ids = story ? parse(params, 'story', 1) : parse(params, wantCards ? 'cards' : related ? 'related' : 'graph', wantCards ? MAX_CARDS : related ? MAX_RELATED : MAX_GRAPH);
  if (!ids) return json({ error: 'bad ids' }, 400);
  const ctx = lookups(request, env, fetchImpl, Date.now() + 8500);
  try {
    if (wantCards) {
      const found = await cardsFor(ids, ctx);
      await countCards(found, ctx);
      await saveCards(ctx);
      return json({ c: Object.fromEntries(found), missing: ids.filter((id) => !found.has(id)) });
    }
    if (story) {
      const { records, missing } = await storyFor(ids[0], ctx);
      const ids2 = [...new Set([...records.keys(), ...[...records.values()].flatMap((r) => r.e.map((e) => e[1]))])].slice(0, MAX_STORY_CARDS);
      const found = await cardsFor(ids2, ctx);
      await saveCards(ctx);
      const body = { g: Object.fromEntries([...records].map(([id, { f, e }]) => [id, { f, e: e.map(([t, o]) => [t, o]) }])), c: Object.fromEntries(found), missing };
      return !missing.length && ids2.every((id) => found.has(id) || !records.get(id)?.f) ? shared(body, 21600) : json(body);
    }
    const { records, missing } = await graphFor(ids, ctx);
    if (!related) {
      await saveCards(ctx); // cards seen on the way are kept too
      const body = { g: Object.fromEntries(records), missing };
      return missing.length ? json(body) : shared(body, 21600);
    }
    const neighbours = [...new Set([...records.values()].flatMap((r) => r.e.map((e) => e[1])))];
    const cardOf = await cardsFor(neighbours, ctx);
    const out = [];
    for (const [id, rec] of records) {
      out.push({ id, relations: rec.e.map(([type, other]) => ({ type, show: cardOf.get(other) })).filter((r) => r.show) });
    }
    await saveCards(ctx);
    const complete = !missing.length && neighbours.every((id) => cardOf.has(id));
    return complete ? shared({ r: out, missing }, 21600) : json({ r: out, missing });
  } catch {
    return json({ error: 'could not read the relations' }, 502);
  }
}
