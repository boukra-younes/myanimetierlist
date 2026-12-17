// MyAnimeList OAuth2 with PKCE ("plain" is the only method MAL supports).
//
// The phone apps log in through the system browser (Google sign-in refuses to run inside an app's web view), which
// keeps its own cookies. So for them, /api/login?app=CHALLENGE marks the login, and the callback hands the browser a
// link back into the app carrying a sealed one-time code instead of setting cookies there. The app then posts the
// code with the secret behind CHALLENGE to /api/callback, which sets the same cookies inside the app. An app that
// catches the link can neither read the code nor use it without that secret.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { json, sameSite } from './http.js';
import { EXPIRED, malSession } from './maltoken.js';
import { anilistToken, establish, publicUser, refresh, withCookies } from './accounts.js';
import { cookie, currentUser, readCookie, seal, sign, unseal, verify } from './session.js';

const MAL_AUTH = 'https://myanimelist.net/v1/oauth2';
const MONTH = 30 * 24 * 3600;
const redirect = (location, cookies = []) => {
  const headers = new Headers({ location, 'cache-control': 'no-store' });
  for (const c of cookies) headers.append('set-cookie', c);
  return new Response(null, { status: 302, headers });
};
const callbackUrl = (request) => new URL('/api/callback', request.url).href;
export const APP_SCHEME = 'com.myanimetierlist.app';
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/; // base64url of a SHA-256
const HANDOFF_MS = 5 * 60 * 1000;
const hash = (text) => createHash('sha256').update(text).digest('base64url');
const sameText = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const escapeHtml = (text) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** The browser's last page of an app login: it opens the app (or offers a button where the browser waits for a tap). */
function backToApp(params, cookies) {
  const link = escapeHtml(`${APP_SCHEME}://login?${new URLSearchParams(params)}`);
  const [title, text] = params.code ? ['Logged in', 'Go back to Tier List to finish.'] : ['Login did not finish', 'Go back to Tier List and try again.'];
  const headers = new Headers({ 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
  for (const c of cookies) headers.append('set-cookie', c);
  return new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<style>:root{color-scheme:dark light}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#111113;color:#ededef;font:16px/1.5 system-ui,sans-serif;text-align:center}@media (prefers-color-scheme:light){body{background:#f4f4f6;color:#17171a}a{background:#17171a!important;color:#fff!important}}h1{font-size:22px;margin:0 0 6px}p{margin:0 0 24px;opacity:.75}a{display:inline-block;padding:12px 28px;border-radius:999px;background:#f4f4f5;color:#111113;font-weight:600;text-decoration:none}</style></head>
<body><main><h1>${title}</h1><p>${text}</p><a id="back" href="${link}">Open Tier List</a></main><script src="/app-return.js"></script></body></html>`, { headers });
}
const configured = (env) => env.MAL_CLIENT_ID && env.MAL_CLIENT_SECRET && env.SESSION_SECRET;

export function login(request, env) {
  if (!configured(env)) return json({ error: 'login is not configured on this server' }, 503);
  const state = randomBytes(16).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  const params = new URL(request.url).searchParams;
  const app = params.get('app');
  const link = params.get('link') === '1'; // add MyAnimeList to the account already logged in
  const url = `${MAL_AUTH}/authorize?${new URLSearchParams({
    response_type: 'code', client_id: env.MAL_CLIENT_ID, state,
    code_challenge: verifier, code_challenge_method: 'plain', redirect_uri: callbackUrl(request),
  })}`;
  const saved = { state, verifier, exp: Date.now() + 600000, ...(CHALLENGE.test(app ?? '') && { app }), ...(link && { link: true }) };
  return redirect(url, [cookie('oauth', sign(saved, env.SESSION_SECRET), 600)]);
}

export async function callback(request, env, fetchImpl = fetch, stores = null) {
  if (!configured(env)) return json({ error: 'login is not configured on this server' }, 503);
  const params = new URL(request.url).searchParams;
  const saved = verify(readCookie(request, 'oauth'), env.SESSION_SECRET);
  const clear = cookie('oauth', '', 0);
  const failed = () => (saved?.app ? backToApp({ error: 'failed' }, [clear]) : redirect('/?login=failed', [clear]));
  if (!saved || !params.get('code') || params.get('state') !== saved.state) return failed();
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
    const identity = { id: me.id, name: me.name, ...(typeof me.picture === 'string' && me.picture.startsWith('https://') && { picture: me.picture }) };
    const tok = { access: tokens.access_token, refresh: tokens.refresh_token, expires: Date.now() + tokens.expires_in * 1000 };
    if (saved.app) return backToApp({ code: seal({ identity, tok, link: !!saved.link, app: saved.app, exp: Date.now() + HANDOFF_MS }, env.SESSION_SECRET) }, [clear]);
    const done = await establish(request, env, stores, { kind: 'mal', identity, tok, link: !!saved.link });
    if (done.error) return redirect(`/?login=${saved.link ? 'link-failed' : 'failed'}&why=${encodeURIComponent(done.error)}`, [clear]);
    return redirect(saved.link ? '/?linked=mal' : '/', [clear, ...done.cookies]);
  } catch (error) {
    console.error('login failed:', error.message);
    return failed();
  }
}

/** POST /api/callback from the app: the sealed code from the browser and the secret behind its challenge. */
export async function appLogin(request, env, now = Date.now(), stores = null) {
  if (!configured(env)) return json({ error: 'login is not configured on this server' }, 503);
  if (!sameSite(request)) return json({ error: 'cross-site request refused' }, 403);
  const body = await request.json().catch(() => null);
  const code = typeof body?.code === 'string' && body.code.length <= 8192 ? unseal(body.code, env.SESSION_SECRET, now) : null;
  const verifier = typeof body?.verifier === 'string' ? body.verifier : '';
  if (!code || !CHALLENGE.test(code.app ?? '') || verifier.length < 43 || !sameText(hash(verifier), code.app)) {
    return json({ error: 'This login has expired. Please log in again.' }, 400);
  }
  const done = await establish(request, env, stores, { kind: 'mal', identity: code.identity, tok: code.tok, link: !!code.link, now });
  if (done.error) return json({ error: done.error }, done.status);
  return withCookies({ ok: true }, 200, done.cookies);
}

// ?profile=1 adds the person's own MyAnimeList statistics.
export async function me(request, env, fetchImpl = fetch, stores = null) {
  const user = currentUser(request, env);
  if (!user) return json({ error: 'not logged in' }, 401);
  let session = user;
  let cookies = [];
  try { ({ session, cookies } = await refresh(request, env, stores, user)); } catch { /* storage down: the cookie still says who it is */ }
  const params = new URL(request.url).searchParams;
  const basic = publicUser(session);
  if (params.get('token') === '1') { // the AniList login kept for this account
    const token = await anilistToken(env, stores, session).catch(() => null);
    return withCookies({ ...basic, anilistToken: token }, 200, cookies);
  }
  if (params.get('profile') !== '1' || !session.mal) return withCookies(basic, 200, cookies);
  const mal = malSession(request, env, fetchImpl);
  if (!mal) return json({ error: EXPIRED }, 401);
  try {
    if (mal.stale() && !(await mal.renew())) return mal.reply({ error: EXPIRED }, 401);
    const res = await mal.call('https://api.myanimelist.net/v2/users/@me?fields=anime_statistics');
    if (res.status === 401) return mal.reply({ error: EXPIRED }, 401);
    if (!res.ok) return mal.reply({ error: `MyAnimeList error ${res.status}` }, 502);
    const body = await res.json();
    const a = body.anime_statistics ?? {};
    return mal.reply({
      ...basic, joined: body.joined_at, location: body.location,
      statistics: {
        days: a.num_days ?? 0, episodes: a.num_episodes ?? 0, meanScore: a.mean_score ?? 0, items: a.num_items ?? 0, rewatched: a.num_times_rewatched ?? 0,
        statuses: { watching: a.num_items_watching, completed: a.num_items_completed, on_hold: a.num_items_on_hold, dropped: a.num_items_dropped, plan_to_watch: a.num_items_plan_to_watch },
      },
    });
  } catch {
    return mal.reply({ error: 'could not reach MyAnimeList' }, 502);
  }
}

export function logout(request) {
  if (!sameSite(request)) return json({ error: 'cross-site request refused' }, 403);
  const headers = new Headers({ 'content-type': 'application/json', 'cache-control': 'no-store' });
  headers.append('set-cookie', cookie('session', '', 0));
  headers.append('set-cookie', cookie('mal_tok', '', 0));
  return new Response('{"ok":true}', { headers });
}
