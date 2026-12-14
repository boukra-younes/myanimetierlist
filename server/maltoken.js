// The logged-in person's MAL tokens: refreshed when needed, one retry on 401.
import { json } from './http.js';
import { cookie, readCookie, sign, verify } from './session.js';

export const EXPIRED = 'Your MyAnimeList login expired. Log out and log in again.';

/** null when there are no usable tokens. Otherwise {call, renew, stale, reply}. */
export function malSession(request, env, fetchImpl) {
  let tok = verify(readCookie(request, 'mal_tok'), env.SESSION_SECRET);
  if (!tok) return null;
  let renewed = false;

  async function renew() {
    const res = await fetchImpl('https://myanimelist.net/v1/oauth2/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: env.MAL_CLIENT_ID, client_secret: env.MAL_CLIENT_SECRET, grant_type: 'refresh_token', refresh_token: tok.refresh }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return false;
    const d = await res.json();
    tok = { access: d.access_token, refresh: d.refresh_token ?? tok.refresh, expires: Date.now() + d.expires_in * 1000, exp: tok.exp };
    renewed = true;
    return true;
  }

  return {
    renew,
    stale: () => tok.expires < Date.now() + 60000,
    async call(url, init = {}) {
      const send = () => fetchImpl(url, { ...init, headers: { ...init.headers, authorization: `Bearer ${tok.access}` }, signal: AbortSignal.timeout(8000) });
      const res = await send();
      if (res.status !== 401 || renewed) return res;
      return (await renew()) ? send() : res;
    },
    // MAL may rotate the refresh token, so new tokens are sent back even when the request itself fails.
    reply: (data, code = 200) => json(data, code, renewed
      ? { 'set-cookie': cookie('mal_tok', sign(tok, env.SESSION_SECRET), Math.max(0, Math.floor((tok.exp - Date.now()) / 1000))) }
      : {}),
  };
}
