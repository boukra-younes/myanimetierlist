export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });

/** Cross-site protection for state-changing requests. */
export function sameSite(request) {
  const origin = request.headers.get('origin');
  if (origin) return origin === new URL(request.url).origin;
  return ['same-origin', 'none'].includes(request.headers.get('sec-fetch-site'));
}
