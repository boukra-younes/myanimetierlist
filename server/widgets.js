// GET /api/mal?widgets=1: everything the phone widgets show, made from the saved account while the app is closed.
// -> { data, watching, airing }: `data` as the page gives it (src/lib/widgetData.js), without suggestions. `watching`:
// MyAnimeList was asked what is being watched; `airing`: AniList was asked when the next episodes air.
import { migrateAny, newList } from '../shared/schema.js';
import { readQueue } from '../src/lib/queue.js';
import { snapshotOf, upNextOf } from '../src/lib/widgetData.js';
import { publicUser } from './accounts.js';
import { json } from './http.js';
import { FIELDS, toEntry } from './mal.js';
import { EXPIRED, malSession } from './maltoken.js';
import { currentUser } from './session.js';

const PAGE = 500;

/** The person's shows, changed last first. Null when MyAnimeList does not answer. */
async function listOf(session, status) {
  const res = await session.call(`https://api.myanimelist.net/v2/users/@me/animelist?${new URLSearchParams({ fields: FIELDS, ...(status && { status }), sort: 'list_updated_at', limit: PAGE, nsfw: 'true' })}`);
  if (res.status === 401) throw Object.assign(new Error(EXPIRED), { expired: true });
  if (!res.ok) return null;
  const body = await res.json();
  return { items: body.data.map(toEntry), all: !body.paging?.next };
}

/** The saved lists with what was changed on MyAnimeList itself since. `watching`: everything watched now; `recent`: the last changes. */
export function withMal({ list, watchlist, deleted }, watching, recent) {
  const items = { ...list.items };
  const saved = { ...watchlist };
  const take = (i) => { items[i.id] = { ...i, ...items[i.id], status: i.status, score: i.score, progress: i.progress, ...(i.episodes && { episodes: i.episodes }) }; };
  for (const i of recent?.items ?? []) {
    if (items[i.id] || (saved[i.id] && i.status !== 'plan_to_watch')) take(i);
    else if (i.status === 'plan_to_watch' && !saved[i.id] && !deleted[`w_${i.id}`]) saved[i.id] = { id: i.id, title: i.title, ...(i.img && { img: i.img }), at: i.updated ?? 0 };
  }
  if (watching) {
    const now = new Set(watching.items.map((i) => i.id));
    if (watching.all) for (const i of Object.values(items)) if (i.status === 'watching' && !now.has(i.id)) items[i.id] = { ...i, status: 'gone' }; // removed there
    watching.items.forEach(take);
  }
  return { list: { ...list, items }, watchlist: saved };
}

/** { id: { episodes, next, format, year, duration } } from AniList, or null when it does not answer. */
async function factsOf(ids, fetchImpl) {
  const parts = [];
  for (let i = 0; i < ids.length; i += 50) parts.push(ids.slice(i, i + 50).map(Number));
  try {
    const pages = await Promise.all(parts.map(async (part) => {
      const res = await fetchImpl('https://graphql.anilist.co', {
        method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, signal: AbortSignal.timeout(5000),
        body: JSON.stringify({ query: 'query($ids:[Int]){Page(perPage:50){media(idMal_in:$ids,type:ANIME){idMal episodes format duration seasonYear nextAiringEpisode{airingAt episode}}}}', variables: { ids: part } }),
      });
      if (!res.ok) throw new Error(`AniList error ${res.status}`);
      return (await res.json()).data.Page.media;
    }));
    return Object.fromEntries(pages.flat().filter((m) => m.idMal).map((m) => [m.idMal, {
      episodes: m.episodes ?? undefined, format: m.format ?? undefined, year: m.seasonYear ?? undefined, duration: m.duration ?? undefined,
      next: m.nextAiringEpisode ? { episode: m.nextAiringEpisode.episode, at: m.nextAiringEpisode.airingAt * 1000 } : null,
    }]));
  } catch { return null; }
}

export async function widgets(request, env, stores, fetchImpl = fetch) {
  const session = currentUser(request, env);
  if (!session) return json({ error: 'not logged in' }, 401);
  if (!stores) return json({ error: 'account storage is not configured' }, 503);
  const mal = session.mal || session.acct.startsWith('mal-') ? malSession(request, env, fetchImpl) : null;
  if (session.mal && !mal) return json({ error: EXPIRED }, 401);
  const reply = mal?.reply ?? json;
  try {
    const fromMal = async () => {
      if (!mal) return [null, null];
      try {
        if (mal.stale() && !(await mal.renew())) throw Object.assign(new Error(EXPIRED), { expired: true });
        const watching = await listOf(mal, 'watching'); // one after the other: the login may be renewed on the way
        return [watching, await listOf(mal)];
      } catch (error) { if (error.expired) throw error; return [null, null]; } // the account alone, then
    };
    const [saved, [watching, recent]] = await Promise.all([stores.lists.get(session.acct), fromMal()]);
    const ws = migrateAny(saved?.value.workspace) ?? { lists: {}, watchlist: {}, deleted: {}, prefs: {} };
    const now = withMal({ list: Object.values(ws.lists)[0] ?? newList(), watchlist: ws.watchlist, deleted: ws.deleted }, watching, recent);
    const queue = readQueue(ws.prefs.queue?.v);
    const ids = [...Object.values(now.list.items).filter((i) => i.status === 'watching').map((i) => i.id), ...upNextOf({ ...now, queue }).ids];
    const facts = ids.length ? await factsOf([...new Set(ids)].slice(0, 150), fetchImpl) : {};
    const data = snapshotOf({ ...now, queue, user: publicUser(session), airing: facts ?? {}, facts: facts ?? {}, rev: saved?.value.rev ?? 0 });
    delete data.discover; // made by the page
    return reply({ data, watching: !!watching, airing: !!facts });
  } catch (error) {
    if (error.expired) return reply({ error: EXPIRED }, 401);
    console.error(error.message);
    return reply({ error: 'storage unavailable' }, 502);
  }
}
