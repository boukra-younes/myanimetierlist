// Cover relay limited to the two artwork hosts.
import { json } from './http.js';

const HOSTS = ['cdn.myanimelist.net', 's4.anilist.co'];
const MAX = 3 * 1024 * 1024;

export async function img(request, fetchImpl = fetch) {
  let url;
  try { url = new URL(new URL(request.url).searchParams.get('url')); } catch { return json({ error: 'invalid url' }, 400); }
  if (url.protocol !== 'https:' || !HOSTS.includes(url.hostname) || url.port || url.username || url.password) return json({ error: 'url not allowed' }, 400);
  try {
    const res = await fetchImpl(url.href, { redirect: 'error', signal: AbortSignal.timeout(8000) });
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || !/^image\/(jpeg|png|webp|gif)/.test(type)) return json({ error: 'not an image' }, 502);
    if (Number(res.headers.get('content-length')) > MAX) return json({ error: 'image too large' }, 413);
    const chunks = [];
    let size = 0;
    for await (const chunk of res.body) {
      size += chunk.length;
      if (size > MAX) return json({ error: 'image too large' }, 413);
      chunks.push(chunk);
    }
    return new Response(Buffer.concat(chunks), { headers: { 'content-type': type, 'cache-control': 'public, max-age=604800, s-maxage=2592000, immutable' } });
  } catch {
    return json({ error: 'could not fetch image' }, 502);
  }
}
