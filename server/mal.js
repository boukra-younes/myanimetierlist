// Public MAL list import, one page per request so the browser can show progress.
import { json } from './http.js';

const PAGE = 500;
const USERNAME = /^[A-Za-z0-9_-]{2,16}$/;

export async function mal(request, env, fetchImpl = fetch) {
  const params = new URL(request.url).searchParams;
  const username = params.get('username') ?? '';
  const offset = Number(params.get('offset') ?? 0);
  if (!USERNAME.test(username) || !Number.isInteger(offset) || offset < 0 || offset > 20000) return json({ error: 'invalid username' }, 400);
  if (!env.MAL_CLIENT_ID) return json({ error: 'MAL_CLIENT_ID is not configured on the server' }, 503);
  const url = `https://api.myanimelist.net/v2/users/${username}/animelist?${new URLSearchParams({
    fields: 'list_status', limit: PAGE, offset, nsfw: 'true',
  })}`;
  try {
    const res = await fetchImpl(url, { headers: { 'x-mal-client-id': env.MAL_CLIENT_ID }, signal: AbortSignal.timeout(9000) });
    if (res.status === 404) return json({ error: 'MyAnimeList user not found' }, 404);
    if (res.status === 403) return json({ error: 'This list is private' }, 403);
    if (res.status === 400 || res.status === 401) return json({ error: 'MyAnimeList refused the request: check MAL_CLIENT_ID' }, 502);
    if (!res.ok) return json({ error: `MyAnimeList error ${res.status}` }, 502);
    const body = await res.json();
    return json({
      items: body.data.map(({ node, list_status }) => ({
        id: String(node.id), title: node.title, status: list_status.status, score: list_status.score ?? 0,
        img: node.main_picture?.large ?? node.main_picture?.medium,
      })),
      next: body.paging?.next ? offset + PAGE : null,
    });
  } catch {
    return json({ error: 'could not reach MyAnimeList' }, 502);
  }
}
