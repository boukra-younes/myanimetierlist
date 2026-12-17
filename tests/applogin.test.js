// Logging in from the phone apps: the browser gets a sealed code instead of cookies, and only the app that started the
// login can turn it into the session (server/auth.js).
import { createHash, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { APP_SCHEME, appLogin, callback, login, me } from '../server/auth.js';
import { seal, unseal } from '../server/session.js';

const env = { SESSION_SECRET: 's', MAL_CLIENT_ID: 'id', MAL_CLIENT_SECRET: 'secret' };
const fake = async (url) => Response.json(url.includes('token') ? { access_token: 'a', refresh_token: 'r', expires_in: 100 } : { id: 7, name: 'me' });
const get = (path, cookie) => new Request(`https://x.test${path}`, { headers: cookie ? { cookie } : {} });
const post = (body, origin = 'https://x.test') => new Request('https://x.test/api/callback', { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
const pair = () => { const verifier = randomBytes(32).toString('base64url'); return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') }; };

/** Runs the browser half: /api/login?app=… then MyAnimeList's return to /api/callback. */
async function browserLogin(challenge, malFetch = fake) {
  const start = login(get(`/api/login?app=${challenge}`), env);
  const oauth = start.headers.get('set-cookie').split(';')[0];
  const state = new URL(start.headers.get('location')).searchParams.get('state');
  return callback(get(`/api/callback?code=c&state=${state}`, oauth), env, malFetch);
}
const linkIn = async (page) => new URL((typeof page === 'string' ? page : await page.text()).match(/href="([^"]+)"/)[1].replaceAll('&#38;', '&'));

describe('app login', () => {
  it('gives the browser a link back into the app, and no cookies but the cleared one', async () => {
    const { challenge } = pair();
    const page = await browserLogin(challenge);
    expect(page.status).toBe(200);
    expect(page.headers.get('content-type')).toContain('text/html');
    expect(page.headers.get('cache-control')).toBe('no-store');
    expect(page.headers.getSetCookie()).toEqual([expect.stringMatching(/^oauth=; .*Max-Age=0/)]);
    const html = await page.text();
    expect(html).toContain('<script src="/app-return.js">');
    const link = await linkIn(html);
    expect(link.protocol).toBe(`${APP_SCHEME}:`);
    expect(link.hostname).toBe('login');
    const code = link.searchParams.get('code');
    expect(Buffer.from(code, 'base64url').toString()).not.toMatch(/"a"|"r"|me/); // tokens are not readable in it
  });

  it('turns the code into the same session cookies, for the app that holds the secret only', async () => {
    const { verifier, challenge } = pair();
    const code = (await linkIn(await browserLogin(challenge))).searchParams.get('code');
    expect((await appLogin(post({ code, verifier: pair().verifier }), env)).status).toBe(400);
    expect((await appLogin(post({ code }), env)).status).toBe(400);
    expect((await appLogin(post({ code, verifier }, 'https://evil.test'), env)).status).toBe(403);
    expect((await appLogin(post({ code, verifier }), env, Date.now() + 6 * 60 * 1000)).status).toBe(400); // expired
    const done = await appLogin(post({ code, verifier }), env);
    expect(done.status).toBe(200);
    const set = done.headers.getSetCookie();
    expect(set.map((c) => c.split('=')[0]).sort()).toEqual(['mal_tok', 'session']);
    expect(set.every((c) => /HttpOnly; Secure; SameSite=Lax/.test(c))).toBe(true);
    const session = set.find((c) => c.startsWith('session=')).split(';')[0];
    expect(await (await me(get('/api/me', session), env)).json()).toEqual({ id: 7, name: 'me', mal: { id: 7, name: 'me' }, ani: null, main: 'mal' });
  });

  it('refuses a code that was tampered with or sealed with another secret', async () => {
    const { verifier, challenge } = pair();
    const code = (await linkIn(await browserLogin(challenge))).searchParams.get('code');
    const flipped = Buffer.from(code, 'base64url'); flipped[40] ^= 1;
    expect((await appLogin(post({ code: flipped.toString('base64url'), verifier }), env)).status).toBe(400);
    const forged = seal({ session: { id: 1, exp: Date.now() + 1e6 }, tok: {}, app: challenge, exp: Date.now() + 1e5 }, 'other');
    expect((await appLogin(post({ code: forged, verifier }), env)).status).toBe(400);
    expect(unseal('not-a-code', 's')).toBeNull();
  });

  it('sends a failed login back to the app too, and leaves the website login as it was', async () => {
    const { challenge } = pair();
    const failed = await browserLogin(challenge, async () => new Response('', { status: 500 }));
    const link = await linkIn(failed);
    expect(link.searchParams.get('error')).toBe('failed');
    expect(link.searchParams.has('code')).toBe(false);
    // Without ?app (or with a malformed one) it is the website's login: cookies and a redirect home.
    for (const path of ['/api/login', '/api/login?app=short', '/api/login?app=<script>']) {
      const start = login(get(path), env);
      const oauth = start.headers.get('set-cookie').split(';')[0];
      const state = new URL(start.headers.get('location')).searchParams.get('state');
      const web = await callback(get(`/api/callback?code=c&state=${state}`, oauth), env, fake);
      expect(web.status).toBe(302);
      expect(web.headers.get('location')).toBe('/');
      expect(web.headers.getSetCookie()).toHaveLength(3);
    }
  });
});
