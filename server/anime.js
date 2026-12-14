import { json } from './http.js';

export async function anime(request, env, fetchImpl = fetch) {
  const id = new URL(request.url).searchParams.get('id') ?? '';
  if (!/^\d{1,8}$/.test(id)) return json({ error: 'invalid id' }, 400);
  if (!env.MAL_CLIENT_ID) return json({ error: 'MAL_CLIENT_ID is not configured on the server' }, 503);
  try {
    const res = await fetchImpl(`https://api.myanimelist.net/v2/anime/${id}?fields=mean,rank,num_list_users`, {
      headers: { 'x-mal-client-id': env.MAL_CLIENT_ID }, signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return json({ error: `MyAnimeList error ${res.status}` }, res.status === 404 ? 404 : 502);
    const d = await res.json();
    return json({ mean: d.mean, rank: d.rank, members: d.num_list_users });
  } catch {
    return json({ error: 'could not reach MyAnimeList' }, 502);
  }
}
