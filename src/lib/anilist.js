// All AniList requests share one queue, at most 30 a minute.
import { followsOf } from './swipeDeck.js';
import { cached, readMany, writeMany } from './cache.js';
import { loadCards } from './cards.js';
import { EXTRA_FORMATS, isLong, isRecap } from './chapter.js';
import { englishName, maybeSplit, mendSplit } from '../../shared/animeCard.js';

const GAP = 2000;
const waiting = [];
let busy = false;
let last = 0;
let recent = []; // send times in the last minute
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function send({ query, variables, token }, retry = true) {
  last = Date.now();
  recent = [...recent.filter((t) => last - t < 60000), last];
  const res = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: JSON.stringify({ query, variables }),
  });
  if (res.status === 429 && retry) {
    await sleep(Math.min(60, Number(res.headers.get('retry-after')) || 10) * 1000);
    return send({ query, variables, token }, false);
  }
  if (token && res.status === 401) throw Object.assign(new Error('Your AniList login expired. Log in with AniList again.'), { expired: true });
  const body = await res.json().catch(() => null);
  if (token && body?.errors?.some((e) => /invalid token|unauthorized/i.test(e.message ?? ''))) throw Object.assign(new Error('Your AniList login expired. Log in with AniList again.'), { expired: true });
  if (res.status === 429) throw Object.assign(new Error('AniList is busy, try again in a minute'), { busy: true });
  if (!res.ok || !body?.data) throw new Error(body?.errors?.[0]?.message ?? 'AniList request failed');
  return body.data;
}

async function pump() {
  if (busy) return;
  busy = true;
  while (waiting.length) {
    const wait = last + GAP - Date.now();
    if (wait > 0) await sleep(wait);
    const job = waiting.shift(); // picked after the pause, so an urgent request can still jump ahead
    try { job.resolve(await send(job)); } catch (error) { job.reject(error); }
  }
  busy = false;
}

/** `urgent` requests (something the person just clicked) go before background ones. */
/** `token` sends the person's AniList login, for their own list. */
export function anilist(query, variables, urgent = false, token = '') {
  return new Promise((resolve, reject) => {
    // Someone is waiting: go at once while there is room in this minute's allowance.
    if (urgent && recent.filter((t) => Date.now() - t < 60000).length < 25) return send({ query, variables, token }).then(resolve, reject);
    waiting[urgent ? 'unshift' : 'push']({ query, variables, token, resolve, reject });
    pump();
  });
}

const CARD = 'idMal title{romaji english} synonyms coverImage{large} format episodes status season seasonYear startDate{year} genres tags{name rank} averageScore popularity bannerImage trailer{id site} studios(isMain:true){nodes{name}}';

// Enough of a show's relations to tell a story movie from a side one.
const LINKS = 'relations{edges{relationType node{type format idMal}}}';
const SERIES = ['TV', 'TV_SHORT', 'ONA'];

/** For movies, OVAs and specials: 'story' (part of a series' sequel chain), 'film' (stands alone) or 'side'. */
export function kindOf(m) {
  if (SERIES.includes(m.format) || !m.format || !m.relations) return undefined;
  const edges = m.relations.edges.filter((e) => e.node?.type === 'ANIME');
  const series = (types) => edges.some((e) => types.includes(e.relationType) && SERIES.includes(e.node.format));
  if (series(['PREQUEL', 'SEQUEL'])) return 'story';
  if (edges.some((e) => e.relationType === 'PARENT') || series(['ALTERNATIVE', 'SPIN_OFF', 'SUMMARY', 'SIDE_STORY'])) return 'side';
  return m.format === 'MOVIE' ? 'film' : 'side';
}

/** The same story in the other medium: the movie cut of a season, or the series version of a movie. */
export function versionsOf(m) {
  const movie = m.format === 'MOVIE';
  if (!movie && !SERIES.includes(m.format)) return [];
  return (m.relations?.edges ?? [])
    .filter((e) => ['ALTERNATIVE', 'SUMMARY', 'COMPILATION', 'CONTAINS'].includes(e.relationType)
      && e.node?.idMal && (movie ? SERIES.includes(e.node.format) : e.node.format === 'MOVIE'))
    .map((e) => String(e.node.idMal));
}

export const plain = (html) => (html ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim();

export { englishName };

/** AniList media -> the shape the app uses. Unknown values are left out, never invented. */
export function toShow(m) {
  if (!m?.idMal) return null;
  const year = m.seasonYear ?? m.startDate?.year;
  const show = {
    id: String(m.idMal),
    title: (englishName(m) || m.title?.romaji || `#${m.idMal}`).slice(0, 300),
    altTitles: [englishName(m) && m.title?.romaji, ...(m.synonyms ?? [])].filter(Boolean).slice(0, 10).map((t) => t.slice(0, 300)),
    genres: (m.genres ?? []).slice(0, 20),
    themes: (m.tags ?? []).filter((t) => t.rank >= 60).map((t) => t.name).slice(0, 12),
  };
  const set = (key, value) => { if (value) show[key] = value; };
  set('img', m.coverImage?.large);
  set('banner', m.bannerImage);
  if (m.trailer?.site === 'youtube' && /^[\w-]{5,20}$/.test(m.trailer.id)) show.trailer = m.trailer.id;
  set('format', m.format);
  set('story', kindOf(m));
  const versions = versionsOf(m);
  if (versions.length) show.versionOf = versions;
  const follows = followsOf((m.relations?.edges ?? []).map((e) => ({ type: e.relationType, format: e.node?.format, id: e.node?.idMal })), m.format);
  if (follows.length) show.follows = follows;
  set('episodes', m.episodes);
  set('airing', m.status);
  set('season', m.season);
  set('year', year);
  set('anilistScore', m.averageScore);
  set('alPopularity', m.popularity);
  set('studio', m.studios?.nodes?.[0]?.name?.slice(0, 80));
  set('source', m.source);
  set('duration', m.duration);
  set('synopsis', plain(m.description));
  return show;
}

/** The fields stored in a list when a discovered show is added. */
export const toItem = (s) => ({
  id: s.id, title: s.title, status: 'plan_to_watch', score: 0, img: s.img, genres: s.genres, altTitles: s.altTitles,
  year: s.year, format: s.format, studio: s.studio, alPopularity: s.alPopularity, en: true,
});

const DAY = 24 * 3600 * 1000;

/** Where a show can be watched legally, as AniList lists it: one link per service, https only. */
export function streamingLinks(links) {
  const seen = new Set();
  return (links ?? []).filter((l) => l?.type === 'STREAMING' && typeof l.url === 'string' && l.url.startsWith('https://') && typeof l.site === 'string')
    .filter((l) => !seen.has(l.site) && seen.add(l.site)).map((l) => ({ site: l.site, url: l.url })).slice(0, 12);
}

export const getDetails = (id) => cached(`details3:${id}`, (v) => (v?.airing === 'RELEASING' ? DAY / 2 : 7 * DAY), async () => {
  const data = await anilist(`query($id:Int){Media(idMal:$id,type:ANIME){${CARD} source duration description(asHtml:false) externalLinks{site url type} relations{edges{relationType node{type idMal title{romaji english} synonyms}}}}}`, { id: Number(id) });
  return {
    ...(await mended(data.Media)),
    watch: streamingLinks(data.Media.externalLinks),
    relations: data.Media.relations.edges.filter((e) => e.node.type === 'ANIME' && e.node.idMal)
      .map((e) => ({ type: e.relationType, id: String(e.node.idMal), title: englishName(e.node) || e.node.title.romaji })),
  };
});

export const getMalFacts = (id) => cached(`mal2:${id}`, DAY, async () => {
  const res = await fetch(`/api/anime?id=${id}&v=2`);
  const body = await res.json();
  if (!res.ok) throw new Error(body.error);
  return body;
});

/** Every poster MyAnimeList has of a show (addresses). */
export const getPosters = (id) => cached(`posters1:${id}`, DAY, async () => {
  const res = await fetch(`/api/anime?pictures=${id}`);
  const body = await res.json();
  if (!res.ok || !Array.isArray(body.pictures)) throw new Error(body.error ?? 'no answer');
  return body.pictures.filter((u) => typeof u === 'string' && u.startsWith('https://cdn.myanimelist.net/'));
});

/** An AniList show in the app's shape; one that is only a part of a MyAnimeList entry gets MyAnimeList's name and episodes. */
async function mended(m) {
  const show = toShow(m);
  return maybeSplit(m) ? mendSplit(show, await getMalFacts(show.id).catch(() => null)) : show;
}

/** A season's shows, with the next episode and which show each one follows. */
export const getSeason = (season, year, page, force, urgent) => cached(`season3:${year}:${season}:${page}`, DAY / 4, async () => {
  const data = await anilist(`query($s:MediaSeason,$y:Int,$p:Int){Page(page:$p,perPage:50){pageInfo{hasNextPage} media(season:$s,seasonYear:$y,type:ANIME,sort:POPULARITY_DESC,isAdult:false){${CARD} source description(asHtml:false) nextAiringEpisode{airingAt episode} ${LINKS}}}}`, { s: season, y: year, p: page }, urgent);
  const shows = (await Promise.all(data.Page.media.map(async (m) => {
    const show = await mended(m);
    if (!show) return null;
    const next = m.nextAiringEpisode;
    if (next) show.next = { at: next.airingAt * 1000, episode: next.episode };
    show.follows = (m.relations?.edges ?? []).filter((e) => e.relationType === 'PREQUEL' && e.node?.idMal).map((e) => String(e.node.idMal));
    return show;
  }))).filter(Boolean);
  return { shows, more: data.Page.pageInfo.hasNextPage };
}, force);

/** Relations and "users also liked" for the favourite shows. */
export const getSeedLinks = (ids, urgent) => cached(`seeds:${[...ids].sort().join(',')}`, DAY, async () => {
  const data = await anilist(`query($ids:[Int]){Page(perPage:30){media(idMal_in:$ids,type:ANIME){${CARD}
    relations{edges{relationType node{type ${CARD} ${LINKS}}}}
    recommendations(perPage:6,sort:RATING_DESC){nodes{mediaRecommendation{type ${CARD} ${LINKS}}}}}}}`, { ids: ids.map(Number) }, urgent);
  return data.Page.media.map((m) => ({
    seed: toShow(m),
    relations: m.relations.edges.filter((e) => e.node.type === 'ANIME').map((e) => ({ type: e.relationType, show: toShow(e.node) })).filter((r) => r.show),
    liked: m.recommendations.nodes.map((n) => n.mediaRecommendation).filter((r) => r?.type === 'ANIME').map(toShow).filter(Boolean),
  }));
});

export const getDiscover = ({ genre, year, format }, page, urgent) => cached(`discover:${genre}:${year}:${format}:${page}`, DAY / 4, async () => {
  const vars = { p: page };
  if (genre) vars.g = genre;
  if (format) vars.f = format;
  if (year) { vars.a = Number(year) * 10000; vars.b = (Number(year) + 1) * 10000; }
  const data = await anilist(`query($p:Int,$g:String,$f:MediaFormat,$a:FuzzyDateInt,$b:FuzzyDateInt){Page(page:$p,perPage:50){pageInfo{hasNextPage}
    media(type:ANIME,genre:$g,format:$f,startDate_greater:$a,startDate_lesser:$b,sort:POPULARITY_DESC,isAdult:false){${CARD} ${LINKS} description(asHtml:false)}}}`, vars, urgent);
  return { shows: data.Page.media.map(toShow).filter(Boolean), more: data.Page.pageInfo.hasNextPage };
});

// ---- a second source for relations ----
// AniList sometimes lacks a link between two seasons. This app's server asks Kitsu as well (and remembers the answer).
const LINK_TYPES = new Set(['SEQUEL', 'PREQUEL', 'SIDE_STORY', 'PARENT', 'SPIN_OFF', 'SUMMARY', 'ALTERNATIVE']);
const LINK_FORMATS = new Set(['TV', 'TV_SHORT', 'MOVIE', 'OVA', 'ONA', 'SPECIAL', 'MUSIC']);

/** What the second source knows: { id: [[type, other id, format or null], ...] }, for the shows it could answer. */
export async function otherLinks(ids) {
  const out = {};
  for (let i = 0; i < ids.length; i += 20) {
    try {
      const res = await fetch(`/api/anime?links=${ids.slice(i, i + 20).join(',')}`);
      if (!res.ok) continue;
      for (const [id, edges] of Object.entries((await res.json()).links ?? {})) {
        if (!/^\d{1,8}$/.test(id) || !Array.isArray(edges)) continue;
        out[id] = edges.filter((e) => Array.isArray(e) && LINK_TYPES.has(e[0]) && /^\d{1,8}$/.test(String(e[1])) && (e[2] == null || LINK_FORMATS.has(e[2])))
          .map(([type, other, format]) => [type, String(other), format ?? null]);
      }
    } catch { /* AniList alone is still good */ }
  }
  return out;
}

// AniList leaves relations empty from the third nesting level down, so only the asked shows and their
// direct neighbours come back complete. Anything further is asked for again.
const NEAR = `relations{edges{relationType node{type ${CARD} relations{edges{relationType node{type ${CARD}}}}}}}`;

// ---- this app's own database of relations (see server/graph.js) ----
// Asked before AniList; whatever it could not answer is asked of AniList directly, as before.
const TYPE = /^[A-Z_]{3,24}$/;
const MAL_ID = /^\d{1,8}$/;
const FORMAT = /^[A-Z_]{2,16}$/;

/** { id: { f, e, k } } for the shows the database answered. */
export async function databaseGraph(ids) {
  const out = new Map();
  try {
    const res = await fetch(`/api/anime?graph=${ids.join(',')}`);
    if (!res.ok) return out;
    for (const [id, rec] of Object.entries((await res.json()).g ?? {})) {
      if (!MAL_ID.test(id) || !Array.isArray(rec?.e) || (rec.f != null && !FORMAT.test(rec.f))) continue;
      const e = rec.e.filter((x) => Array.isArray(x) && TYPE.test(x[0]) && MAL_ID.test(String(x[1])) && (x[2] == null || FORMAT.test(x[2]))).map(([t, o, f]) => [t, String(o), f ?? null]);
      out.set(id, { f: rec.f ?? null, e, k: true });
    }
  } catch { /* AniList directly */ }
  return out;
}

/** Puts the records of `ids` in memory, from the browser's store or this app's database. */
async function fill(ids) {
  const unknown = ids.filter((id) => !seriesMemo.has(id));
  for (const [key, value] of Object.entries(await readMany(unknown.map((id) => `series1:${id}`), SERIES_TTL))) seriesMemo.set(key.slice(8), value);
  const ask = unknown.filter((id) => !seriesMemo.has(id));
  for (let i = 0; i < ask.length; i += 50) {
    const answered = await databaseGraph(ask.slice(i, i + 50));
    for (const [id, rec] of answered) seriesMemo.set(id, rec);
    await writeMany([...answered].map(([id, rec]) => [`series1:${id}`, rec]));
  }
}

/**
 * Notes on the films, specials and OVAs of a sequel chain what decides whether they are a chapter (chapter.js):
 * `long`, and `recap` for one that only tells a season again. Kept in memory only. `alone`: also the ones outside a chain.
 */
async function noteRoles(ids, alone = false) {
  const ask = [...new Set(ids)].filter((id) => {
    const rec = seriesMemo.get(id);
    return rec && rec.recap === undefined && (rec.f === 'MOVIE' || EXTRA_FORMATS.has(rec.f)) && (alone || rec.e.some(([type]) => type === 'SEQUEL' || type === 'PREQUEL'));
  });
  if (!ask.length) return;
  // What they hang off, and the films before them, back to the first.
  const near = (id, types) => (seriesMemo.get(id)?.e ?? []).filter(([type]) => types.includes(type)).map(([, other]) => other);
  await fill([...new Set(ask.flatMap((id) => near(id, ['PARENT', 'PREQUEL', 'SEQUEL', 'ALTERNATIVE'])))]);
  let films = ask.filter((id) => seriesMemo.get(id).f === 'MOVIE');
  for (let round = 0; films.length && round < 6; round++) {
    films = [...new Set(films.flatMap((id) => near(id, ['PREQUEL'])))].filter((id) => !seriesMemo.has(id));
    await fill(films);
  }
  const { cards } = await loadCards([...new Set(ask.flatMap((id) => [id, ...near(id, ['ALTERNATIVE'])]))]);
  const linksOf = (id) => seriesMemo.get(id)?.e;
  for (const id of ask) {
    if (!cards.has(id)) continue; // asked again next time
    seriesMemo.set(id, { ...seriesMemo.get(id), long: isLong(cards.get(id)), recap: isRecap(id, seriesMemo.get(id).f, linksOf, (x) => cards.get(x)?.year) });
  }
}
const plainRecord = ({ f, e, k }) => ({ f, e, ...(k && { k }) });

/** What each show is directly linked to (Map of id -> { f, e }), from the browser's store and this app's database only. */
export async function getLinks(ids) {
  const wanted = [...new Set(ids.map(String))];
  await fill(wanted);
  // What comes before each show too, and on through recaps and extras to the chapter before those.
  const all = new Set(wanted);
  let level = wanted;
  for (let round = 0; level.length && round < 6; round++) {
    level = [...new Set(level.flatMap((id) => (seriesMemo.get(id)?.e ?? []).filter(([type]) => type === 'PREQUEL').map(([, other]) => other)))].filter((id) => !all.has(id));
    level.forEach((id) => all.add(id));
    await fill(level);
    level = level.filter((id) => ['MOVIE', ...EXTRA_FORMATS].includes(seriesMemo.get(id)?.f));
  }
  await noteRoles([...all], true);
  const { cards } = await loadCards([...all]);
  return new Map([...all].filter((id) => seriesMemo.has(id)).map((id) => [id, { ...seriesMemo.get(id), year: cards.get(id)?.year }]));
}

export const showOk = (s) => s && typeof s === 'object' && MAL_ID.test(String(s.id)) && typeof s.title === 'string' && (s.img === undefined || (typeof s.img === 'string' && s.img.startsWith('https://')));

/** The database's answer in the shape getRelations returns, for the shows it could answer. */
export async function databaseRelations(ids) {
  const out = new Map();
  await Promise.all(Array.from({ length: Math.ceil(ids.length / 10) }, async (_, i) => {
    try {
      const res = await fetch(`/api/anime?related=${ids.slice(i * 10, i * 10 + 10).join(',')}`);
      if (!res.ok) return;
      for (const r of (await res.json()).r ?? []) {
        if (!MAL_ID.test(String(r?.id)) || !Array.isArray(r.relations)) continue;
        out.set(String(r.id), { id: String(r.id), relations: r.relations.filter((x) => TYPE.test(x?.type) && showOk(x.show)).map((x) => ({ type: x.type, show: x.show })) });
      }
    } catch { /* AniList directly */ }
  }));
  return out;
}

/** For each id and its neighbours, [{ id, relations: [{ type, show }] }]. */
export const getRelations = (ids) => cached(`relations6:${[...ids].sort().join(',')}`, DAY, async () => {
  const known = await databaseRelations(ids.map(String));
  const rest = ids.map(String).filter((id) => !known.has(id));
  if (!rest.length) return [...known.values()];
  return [...known.values(), ...(await directRelations(rest))];
});

async function directRelations(ids) {
  const data = await anilist(`query($ids:[Int]){Page(perPage:50){media(idMal_in:$ids,type:ANIME){idMal ${NEAR}}}}`, { ids: ids.map(Number) }, true);
  const found = new Map();
  const record = (m) => {
    const edges = (m.relations?.edges ?? []).filter((e) => e.node?.type === 'ANIME');
    if (m.idMal && !found.has(String(m.idMal))) found.set(String(m.idMal), { id: String(m.idMal), relations: edges.map((e) => ({ type: e.relationType, show: toShow(e.node) })).filter((r) => r.show) });
  };
  // Asked-for shows first: they are the complete ones.
  for (const m of data.Page.media) record(m);
  for (const m of data.Page.media) for (const e of m.relations.edges) if (e.node?.type === 'ANIME') record(e.node);
  // Links only the second source has, for the shows that were asked about.
  const extra = await otherLinks(ids.map(String));
  const wanted = new Set();
  const adds = [];
  for (const [id, edges] of Object.entries(extra)) {
    const entry = found.get(id);
    if (!entry) continue;
    for (const [type, other] of edges) {
      if (entry.relations.some((r) => r.type === type && r.show.id === other)) continue;
      adds.push([entry, type, other]);
      wanted.add(other);
    }
  }
  if (wanted.size) {
    const shows = new Map();
    try {
      const list = [...wanted].slice(0, 50);
      const more = await anilist(`query($ids:[Int]){Page(perPage:50){media(idMal_in:$ids,type:ANIME){${CARD}}}}`, { ids: list.map(Number) }, true);
      for (const m of more.Page.media) { const s = toShow(m); if (s) shows.set(s.id, s); }
    } catch { /* AniList alone is still good */ }
    for (const [entry, type, other] of adds) if (shows.has(other)) entry.relations.push({ type, show: shows.get(other) });
  }
  return [...found.values()];
}

const searchPage = (text, page) => cached(`search:${text.toLowerCase()}:${page}`, DAY, async () => {
  const data = await anilist(`query($q:String,$p:Int){Page(page:$p,perPage:50){pageInfo{hasNextPage} media(search:$q,type:ANIME,isAdult:false,sort:SEARCH_MATCH){${CARD} description(asHtml:false)}}}`, { q: text, p: page });
  return { more: data.Page.pageInfo.hasNextPage, shows: data.Page.media.map(toShow).filter(Boolean).map((s) => (s.anilistScore ? { ...s, mean: s.anilistScore / 10 } : s)) };
});

/** All pages (at most 10), handed over one by one; `wanted()` false stops early. */
export async function searchAniList(text, onPage, wanted) {
  for (let page = 1; page <= 10 && wanted(); page++) {
    const { shows, more } = await searchPage(text, page);
    onPage(shows);
    if (!more) break;
  }
}

/** Which earlier shows each of up to 50 shows continues (a light query, for MyAnimeList rankings). */
export const getFollows = (ids) => cached(`follows2:${[...ids].sort().join(',')}`, DAY, async () => {
  const data = await anilist(`query($ids:[Int]){Page(perPage:50){media(idMal_in:$ids,type:ANIME){idMal format ${LINKS}}}}`, { ids: ids.map(Number) }, true);
  return Object.fromEntries(data.Page.media.map((m) => [String(m.idMal), followsOf((m.relations?.edges ?? []).map((e) => ({ type: e.relationType, format: e.node?.format, id: e.node?.idMal })), m.format)]));
});

/** Sequel and prequel links [idA, idB] reaching from up to 50 shows, following chains. Light: ids only. */

// ---- series records: what each show links to, kept per show for a week ----
const seriesMemo = new Map();
const SERIES_TTL = 7 * DAY;
const STEP = 'relationType node{type idMal format';

/**
 * Records for `ids` and for the seasons between them, so a gap in a list still joins a series.
 * Each answer also carries the neighbours' links, so one request reaches two steps.
 */
// The second source's links are added to the saved records once, marked with `k`. They are asked for one batch at a time.
let topping = Promise.resolve();
async function topUp(ids, until = Infinity) {
  const changed = [];
  const run = async () => {
    const need = ids.filter((id) => seriesMemo.has(id) && !seriesMemo.get(id).k);
    for (let i = 0; i < need.length && Date.now() < until; i += 20) {
      const got = await otherLinks(need.slice(i, i + 20));
      for (const [id, edges] of Object.entries(got)) {
        const rec = seriesMemo.get(id);
        if (!rec || rec.k) continue;
        const have = new Set(rec.e.map(([t, o]) => `${t}:${o}`));
        seriesMemo.set(id, { ...rec, e: [...rec.e, ...edges.filter(([t, o]) => !have.has(`${t}:${o}`))], k: true });
        changed.push(id);
      }
    }
    await writeMany(changed.map((id) => [`series1:${id}`, plainRecord(seriesMemo.get(id))]));
  };
  topping = topping.then(run, run);
  await topping;
  return changed;
}

/**
 * `onLater(records)`: when given, the second source is read after the records are returned (it can take a while the
 * first time) and the better records are handed over then. Without it, it is waited for, for a few seconds.
 */
export async function getSeriesRecords(ids, onProgress = () => {}, onLater) {
  const record = (m) => ({ f: m.format ?? null, e: (m.relations?.edges ?? []).filter((e) => e.node?.type === 'ANIME' && e.node.idMal).map((e) => [e.relationType, String(e.node.idMal), e.node.format ?? null]) });
  const asked = new Set();
  let level = [...new Set(ids.map(String))];
  let own = false; // the database answered: its records come one show at a time, so the walk may go further
  for (let round = 0; level.length && round < (own ? 8 : 4); round++) {
    level.forEach((id) => asked.add(id));
    const touched = [...level];
    const unknown = level.filter((id) => !seriesMemo.has(id));
    const stored = await readMany(unknown.map((id) => `series1:${id}`), SERIES_TTL);
    for (const [key, value] of Object.entries(stored)) seriesMemo.set(key.slice(8), value);
    const ask = unknown.filter((id) => !seriesMemo.has(id));
    const fresh = [];
    for (let i = 0; i < ask.length; i += 50) {
      const asked50 = ask.slice(i, i + 50);
      if (round === 0) onProgress(Math.min(i + 50, ask.length), ask.length);
      const answered = await databaseGraph(asked50);
      for (const [id, rec] of answered) { seriesMemo.set(id, rec); fresh.push(id); own = true; }
      const batch = asked50.filter((id) => !answered.has(id));
      if (!batch.length) continue;
      const data = await anilist(`query($ids:[Int]){Page(perPage:50){media(idMal_in:$ids,type:ANIME){idMal format relations{edges{${STEP} relations{edges{${STEP}}}}}}}}}}`, { ids: batch.map(Number) }, true); // urgent: someone is waiting on the grouping
      for (const m of data.Page.media) {
        if (!m.idMal) continue;
        seriesMemo.set(String(m.idMal), record(m));
        fresh.push(String(m.idMal));
        for (const e of m.relations?.edges ?? []) {
          const n = e.node;
          if (n?.type !== 'ANIME' || !n.idMal || seriesMemo.has(String(n.idMal))) continue;
          seriesMemo.set(String(n.idMal), record(n));
          fresh.push(String(n.idMal));
        }
      }
      // Not on AniList: remembered as alone, so it is not asked about again.
      for (const id of batch) if (!seriesMemo.has(id)) { seriesMemo.set(id, { f: null, e: [] }); fresh.push(id); }
    }
    await writeMany(fresh.map((id) => [`series1:${id}`, seriesMemo.get(id)]));
    if (!onLater) await topUp(touched, Date.now() + 6000).catch(() => {});
    // Seasons these point to: the next round looks them up, so a gap of several seasons still joins.
    const next = new Set();
    for (const id of [...touched, ...fresh]) for (const [type, other] of seriesMemo.get(id)?.e ?? []) {
      if ((type === 'SEQUEL' || type === 'PREQUEL') && !asked.has(other)) next.add(other);
    }
    level = [...next].slice(0, 400);
  }
  await noteRoles([...asked]);
  if (onLater) topUp([...asked]).then((changed) => { if (changed.length) onLater(new Map(seriesMemo)); }, () => {});
  return new Map(seriesMemo);
}

/** For shows being watched: episode count and the next episode to air. { id: { episodes, next: { episode, at } } } */
export const getAiring = (ids) => cached(`airing1:${[...ids].sort().join(',')}`, 3 * 3600 * 1000, async () => {
  const out = {};
  for (let i = 0; i < ids.length; i += 50) {
    const data = await anilist('query($ids:[Int]){Page(perPage:50){media(idMal_in:$ids,type:ANIME){idMal episodes nextAiringEpisode{airingAt episode}}}}', { ids: ids.slice(i, i + 50).map(Number) });
    for (const m of data.Page.media) {
      if (!m.idMal) continue;
      const next = m.nextAiringEpisode;
      out[String(m.idMal)] = { episodes: m.episodes ?? null, next: next ? { episode: next.episode, at: next.airingAt * 1000 } : null };
    }
  }
  return out;
});

/** IMDb episode ratings, from this app's server. */
// While the server is still reading English names (`partial`), nothing is kept: the next look asks again. An answer it could not
// look everything up for (`rough`) is kept for a few minutes. `v` says which answer this page understands.
export const getEpisodeRatings = (id, force = false) => cached(`imdb10:${id}`, (v) => (v?.partial ? 0 : v?.rough ? 5 * 60 * 1000 : 12 * 3600 * 1000), async () => {
  const res = await fetch(`/api/episodes?id=${encodeURIComponent(id)}&v=9`);
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Could not load the ratings');
  return res.json();
}, force);
