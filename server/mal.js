// Public MAL list import, one page per request so the browser can show progress.
import { STATUSES } from '../shared/schema.js';
import { json } from './http.js';
import { EXPIRED, malSession } from './maltoken.js';
import { currentUser } from './session.js';

const PAGE = 500;
const USERNAME = /^[A-Za-z0-9_-]{2,16}$/;

export const FIELDS = 'list_status{status,score,num_episodes_watched,is_rewatching,updated_at,start_date,finish_date,num_times_rewatched},alternative_titles,num_episodes';
/** One entry of a list as MyAnimeList sends it -> as the app keeps it. */
export const toEntry = ({ node, list_status }) => ({
  // English where MAL has one; the original stays searchable.
  ...(node.alternative_titles?.en ? { title: node.alternative_titles.en, altTitles: [node.title], en: true } : { title: node.title }),
  id: String(node.id), status: list_status.status, score: list_status.score ?? 0,
  img: node.main_picture?.large ?? node.main_picture?.medium,
  progress: list_status.num_episodes_watched ?? 0,
  ...(node.num_episodes > 0 && { episodes: node.num_episodes }),
  ...(list_status.start_date && { started: list_status.start_date }), ...(list_status.finish_date && { finished: list_status.finish_date }),
  ...(list_status.num_times_rewatched > 0 && { rewatched: list_status.num_times_rewatched }),
  ...(list_status.updated_at && { updated: Date.parse(list_status.updated_at) || undefined }),
});

export async function mal(request, env, fetchImpl = fetch) {
  const params = new URL(request.url).searchParams;
  const mine = params.get('me') === '1'; // the logged-in person's own list, private or not
  const username = mine ? '@me' : params.get('username') ?? '';
  const status = params.get('status'); // only shows with this status: what the phone widgets ask for
  const offset = Number(params.get('offset') ?? 0);
  if ((!mine && !USERNAME.test(username)) || !Number.isInteger(offset) || offset < 0 || offset > 20000 || (status && !STATUSES.includes(status))) return json({ error: 'invalid username' }, 400);
  if (!env.MAL_CLIENT_ID) return json({ error: 'MAL_CLIENT_ID is not configured on the server' }, 503);
  let session = null;
  if (mine) {
    if (!currentUser(request, env)) return json({ error: 'not logged in' }, 401);
    session = malSession(request, env, fetchImpl);
    if (!session) return json({ error: EXPIRED }, 401);
  }
  const reply = session?.reply ?? json;
  const url = `https://api.myanimelist.net/v2/users/${username}/animelist?${new URLSearchParams({
    fields: FIELDS, limit: PAGE, offset, nsfw: 'true', ...(status && { status }),
  })}`;
  try {
    if (session?.stale() && !(await session.renew())) return reply({ error: EXPIRED }, 401);
    const res = session
      ? await session.call(url)
      : await fetchImpl(url, { headers: { 'x-mal-client-id': env.MAL_CLIENT_ID }, signal: AbortSignal.timeout(9000) });
    if (session && res.status === 401) return reply({ error: EXPIRED }, 401);
    if (res.status === 404) return reply({ error: 'MyAnimeList user not found' }, 404);
    if (res.status === 403) return reply({ error: 'This list is private' }, 403);
    if (res.status === 400 || res.status === 401) return reply({ error: 'MyAnimeList refused the request: check MAL_CLIENT_ID' }, 502);
    if (!res.ok) return reply({ error: `MyAnimeList error ${res.status}` }, 502);
    const body = await res.json();
    return reply({
      items: body.data.map(toEntry),
      next: body.paging?.next ? offset + PAGE : null,
    });
  } catch {
    return reply({ error: 'could not reach MyAnimeList' }, 502);
  }
}
