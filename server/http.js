export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });

/**
 * A complete answer that is the same for everyone (public facts about shows, never anything of an account): Vercel
 * keeps it for `seconds` and may show it for a day longer while it fetches a new one.
 */
export const shared = (data, seconds) => json(data, 200, { 'cache-control': `public, max-age=300, s-maxage=${seconds}, stale-while-revalidate=86400` });

/** Cross-site protection for state-changing requests. */
export function sameSite(request) {
  const origin = request.headers.get('origin');
  if (origin) return origin === new URL(request.url).origin;
  return ['same-origin', 'none'].includes(request.headers.get('sec-fetch-site'));
}
