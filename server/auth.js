// MyAnimeList OAuth2 with PKCE ("plain" is the only method MAL supports).
import { randomBytes } from 'node:crypto';
import { json, sameSite } from './http.js';
import { cookie, currentUser, readCookie, sign, verify } from './session.js';

const MAL_AUTH = 'https://myanimelist.net/v1/oauth2';
const MONTH = 30 * 24 * 3600;
const redirect = (location, cookies = []) => {
  const headers = new Headers({ location, 'cache-control': 'no-store' });
  for (const c of cookies) headers.append('set-cookie', c);
  return new Response(null, { status: 302, headers });
};
const callbackUrl = (request) => new URL('/api/callback', request.url).href;
const configured = (env) => env.MAL_CLIENT_ID && env.MAL_CLIENT_SECRET && env.SESSION_SECRET;

export function login(request, env) {
  if (!configured(env)) return json({ error: 'login is not configured on this server' }, 503);
  const state = randomBytes(16).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  const url = `${MAL_AUTH}/authorize?${new URLSearchParams({
    response_type: 'code', client_id: env.MAL_CLIENT_ID, state,
    code_challenge: verifier, code_challenge_method: 'plain', redirect_uri: callbackUrl(request),
  })}`;
  return redirect(url, [cookie('oauth', sign({ state, verifier, exp: Date.now() + 600000 }, env.SESSION_SECRET), 600)]);
}

export async function callback(request, env, fetchImpl = fetch) {
  if (!configured(env)) return json({ error: 'login is not configured on this server' }, 503);
  const params = new URL(request.url).searchParams;
  const saved = verify(readCookie(request, 'oauth'), env.SESSION_SECRET);
  const clear = cookie('oauth', '', 0);
  if (!saved || !params.get('code') || params.get('state') !== saved.state) return redirect('/?login=failed', [clear]);
  try {
    const tokenRes = await fetchImpl(`${MAL_AUTH}/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: env.MAL_CLIENT_ID, client_secret: env.MAL_CLIENT_SECRET, grant_type: 'authorization_code',
        code: params.get('code'), code_verifier: saved.verifier, redirect_uri: callbackUrl(request),
      }),
    });
    if (!tokenRes.ok) throw new Error(`token ${tokenRes.status}`);
    const tokens = await tokenRes.json();
    const meRes = await fetchImpl('https://api.myanimelist.net/v2/users/@me', { headers: { authorization: `Bearer ${tokens.access_token}` } });
    if (!meRes.ok) throw new Error(`profile ${meRes.status}`);
    const me = await meRes.json();
    const exp = Date.now() + MONTH * 1000;
    return redirect('/', [
      clear,
      cookie('session', sign({ id: me.id, name: me.name, picture: me.picture, exp }, env.SESSION_SECRET), MONTH),
      cookie('mal_tok', sign({ access: tokens.access_token, refresh: tokens.refresh_token, expires: Date.now() + tokens.expires_in * 1000, exp }, env.SESSION_SECRET), MONTH),
    ]);
  } catch (error) {
    console.error('login failed:', error.message);
    return redirect('/?login=failed', [clear]);
  }
}

export function me(request, env) {
  const user = currentUser(request, env);
  return user ? json({ id: user.id, name: user.name }) : json({ error: 'not logged in' }, 401);
}

export function logout(request) {
  if (!sameSite(request)) return json({ error: 'cross-site request refused' }, 403);
  const headers = new Headers({ 'content-type': 'application/json', 'cache-control': 'no-store' });
  headers.append('set-cookie', cookie('session', '', 0));
  headers.append('set-cookie', cookie('mal_tok', '', 0));
  return new Response('{"ok":true}', { headers });
}
