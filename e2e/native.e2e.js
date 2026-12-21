import { readFileSync } from 'node:fs';
import { callback, login } from '../server/auth.js';
import { expect, nav, seed, test, workspace } from './helpers.js';

// Inside the Android app, Capacitor's native side adds `androidBridge` and the plugin list before the page loads, and
// plugin calls go through nativePromise and nativeCallback. This stands in for it and records the calls.
const asAndroidApp = (page, build = '1') => page.addInitScript((appBuild) => {
  window.nativeCalls = JSON.parse(sessionStorage.getItem('nativeCalls') ?? '[]'); // kept across reloads
  window.nativeListeners = {};
  window.androidBridge = { postMessage() {} };
  const answers = { getInfo: { id: 'com.myanimetierlist.app', name: 'Tier List', version: '1.1', build: appBuild }, getLaunchUrl: {} };
  window.Capacitor = {
    PluginHeaders: [
      { name: 'Browser', methods: [{ name: 'open', rtype: 'promise' }, { name: 'close', rtype: 'promise' }] },
      { name: 'LocalNotifications', methods: ['checkPermissions', 'requestPermissions', 'getPending', 'cancel', 'schedule'].map((name) => ({ name, rtype: 'promise' })) },
      { name: 'App', methods: ['addListener', 'removeListener', 'minimizeApp', 'getInfo', 'getLaunchUrl'].map((name) => ({ name, rtype: name === 'addListener' ? 'callback' : 'promise' })) },
    ],
    nativePromise(plugin, method, options) {
      window.nativeCalls.push([plugin, method, options ?? {}]);
      sessionStorage.setItem('nativeCalls', JSON.stringify(window.nativeCalls));
      if (method === 'checkPermissions') return Promise.resolve({ display: sessionStorage.getItem('notifPerm') ?? 'prompt' });
      if (method === 'requestPermissions') { sessionStorage.setItem('notifPerm', 'granted'); return Promise.resolve({ display: 'granted' }); }
      if (method === 'getPending') return Promise.resolve({ notifications: [] });
      return Promise.resolve(answers[method] ?? {});
    },
    nativeCallback(plugin, method, options, callback) {
      if (method === 'addListener') window.nativeListeners[options.eventName] = callback;
      return 'callback-1';
    },
  };
}, build);
const calls = (page) => page.evaluate(() => window.nativeCalls);
const pressBack = async (page) => {
  await page.waitForFunction(() => window.nativeListeners.backButton);
  await page.evaluate(() => window.nativeListeners.backButton({ canGoBack: false }));
};

test('android app: links to other sites open in the in-app browser, not in place of the app', async ({ page }) => {
  await asAndroidApp(page);
  await seed(page, workspace(6));
  await page.goto('/');
  await page.getByRole('button', { name: /^Show 1, / }).click();
  const link = page.getByRole('link', { name: 'MyAnimeList' });
  await expect(link).toBeVisible();
  await page.waitForFunction(() => window.nativeListeners.backButton); // the app's extras are ready
  await watchLinks(page);
  await link.click();
  expect(await page.evaluate(() => window.linkTaken)).toBe(true);
  await expect.poll(() => calls(page)).toContainEqual(['Browser', 'open', { url: 'https://myanimelist.net/anime/1' }]);
});

test('android app: back closes what is open, then goes to the Editor, then leaves the app', async ({ page }) => {
  await asAndroidApp(page);
  await seed(page, workspace(6));
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await expect(settings).toBeVisible();
  await pressBack(page);
  await expect(settings).toBeHidden();

  await nav(page, 'Library');
  await page.getByRole('button', { name: 'Account' }).first().click();
  await expect(page.locator('.avatar-menu')).toBeVisible();
  await pressBack(page);
  await expect(page.locator('.avatar-menu')).toBeHidden();
  await expect(page.locator('main')).toHaveAttribute('data-view', 'library');

  await pressBack(page);
  await expect(page.locator('main')).toHaveAttribute('data-view', 'editor');
  expect(await calls(page)).not.toContainEqual(['App', 'minimizeApp', {}]);

  await pressBack(page);
  await expect.poll(() => calls(page)).toContainEqual(['App', 'minimizeApp', {}]);
});

test('android app: nothing offers to install it, since it already is', async ({ page }) => {
  await asAndroidApp(page);
  await seed(page, workspace(6));
  await page.goto('/');
  await page.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => Promise.resolve(); e.userChoice = Promise.resolve({ outcome: 'accepted' }); window.dispatchEvent(e); });
  await page.getByRole('button', { name: 'Account' }).first().click();
  await expect(page.getByRole('menuitem', { name: 'Install app' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
  await expect(page.getByRole('dialog', { name: 'Settings' }).getByRole('heading', { name: 'App' })).toHaveCount(0);
});

// Records whether the app stopped the link's own new tab, then stops it here so no outside site is opened.
const watchLinks = (page) => page.evaluate(() => window.addEventListener('click', (e) => {
  if (!e.target.closest('a[target="_blank"]')) return;
  window.linkTaken = e.defaultPrevented;
  e.preventDefault();
}));

test('website: links to other sites still open in a new tab, and nothing native loads', async ({ page }) => {
  const scripts = [];
  page.on('response', (r) => { if (r.url().endsWith('.js')) scripts.push(r.text().catch(() => '')); });
  await seed(page, workspace(6));
  await page.goto('/');
  await page.getByRole('button', { name: /^Show 1, / }).click();
  const link = page.getByRole('link', { name: 'MyAnimeList' });
  await expect(link).toHaveAttribute('target', '_blank');
  await watchLinks(page);
  await link.click();
  expect(await page.evaluate(() => window.linkTaken)).toBe(false);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
  await expect(page.getByRole('dialog', { name: 'Settings' }).getByRole('heading', { name: 'App' })).toBeVisible();
  expect(await page.evaluate(() => window.Capacitor)).toBeUndefined();
  const bodies = await Promise.all(scripts);
  expect(bodies.length).toBeGreaterThan(0);
  expect(bodies.filter((b) => b.includes('PluginHeaders'))).toEqual([]); // Capacitor's runtime stays unloaded
});

test('android app: login runs in the browser sheet, and the link back logs the app in', async ({ page }) => {
  await asAndroidApp(page, '2');
  const posted = [];
  await page.route('**/api/callback', async (r) => {
    posted.push(r.request().postDataJSON());
    await r.fulfill({ json: { ok: true } });
  });
  await page.route('**/api/me', (r) => r.fulfill(posted.length ? { json: { id: 7, name: 'tester' } } : { status: 401, json: {} }));
  await page.goto('/#welcome');
  await page.waitForFunction(() => window.nativeListeners.appUrlOpen);
  await page.getByRole('button', { name: 'Log in with MyAnimeList' }).click();

  await expect.poll(() => calls(page)).toContainEqual(['Browser', 'open', { url: expect.stringMatching(/\/api\/login\?app=[\w-]{43}$/) }]);
  const opened = (await calls(page)).find(([p, m]) => p === 'Browser' && m === 'open')[2].url;
  const verifier = await page.evaluate(() => localStorage.getItem('atl:app-login'));
  const challenge = await page.evaluate(async (v) => {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)));
    return btoa(String.fromCharCode(...digest)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }, verifier);
  expect(opened.endsWith(`app=${challenge}`)).toBe(true);
  expect(page.url()).toContain('#welcome'); // the app itself stays where it was

  await page.evaluate(() => window.nativeListeners.appUrlOpen({ url: 'com.myanimetierlist.app://login?code=sealed-code' }));
  await page.waitForURL((url) => url.pathname === '/' && !url.hash && !url.search);
  expect(posted).toEqual([{ code: 'sealed-code', verifier }]);
  expect((await calls(page)).filter(([p, m]) => p === 'Browser' && m === 'close')).toHaveLength(1);
  await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
  await expect(page.getByText('Logged in as tester')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('atl:app-login'))).toBeNull();

  // The same link again (the app reopened from it, or a stray copy) does nothing: the secret was used up.
  await page.waitForFunction(() => window.nativeListeners.appUrlOpen);
  await page.evaluate(() => window.nativeListeners.appUrlOpen({ url: 'com.myanimetierlist.app://login?code=sealed-code' }));
  await page.waitForTimeout(300);
  expect(posted).toHaveLength(1);
});

test('android app: a login that failed in the browser comes back as failed', async ({ page }) => {
  await asAndroidApp(page, '2');
  await page.addInitScript(() => { if (location.search.includes('login=failed')) localStorage.removeItem('atl:guest'); });
  await page.goto('/#welcome');
  await page.waitForFunction(() => window.nativeListeners.appUrlOpen);
  await page.getByRole('button', { name: 'Log in with MyAnimeList' }).click();
  await expect.poll(() => calls(page)).toContainEqual(['Browser', 'open', expect.anything()]);
  await page.evaluate(() => window.nativeListeners.appUrlOpen({ url: 'com.myanimetierlist.app://login?error=failed' }));
  await expect(page.getByRole('alert')).toHaveText('MyAnimeList login failed. Please try again.');
  expect((await calls(page)).filter(([p, m]) => p === 'Browser' && m === 'close')).toHaveLength(1);
});

for (const [who, build] of [['website', null], ['android app built before the browser login', '1']]) {
  test(`${who}: logging in still goes to MyAnimeList in place`, async ({ page }) => {
    if (build) await asAndroidApp(page, build);
    await page.route('**/api/login', (r) => r.fulfill({ contentType: 'text/html', body: '<title>MyAnimeList login</title>' }));
    await page.goto('/#welcome');
    if (build) await page.waitForFunction(() => window.nativeListeners.backButton);
    await page.getByRole('button', { name: 'Log in with MyAnimeList' }).click();
    await page.waitForURL('**/api/login');
    await expect(page).toHaveTitle('MyAnimeList login');
  });
}

test('browser: the last page of an app login opens the app, within the site\'s security policy', async ({ page }) => {
  // The real server answer for a finished app login, served under the site's Content-Security-Policy.
  const env = { SESSION_SECRET: 's', MAL_CLIENT_ID: 'id', MAL_CLIENT_SECRET: 'secret' };
  const start = login(new Request(`https://x.test/api/login?app=${'a'.repeat(43)}`), env);
  const state = new URL(start.headers.get('location')).searchParams.get('state');
  const mal = async (url) => Response.json(url.includes('token') ? { access_token: 'a', refresh_token: 'r', expires_in: 100 } : { id: 7, name: 'me' });
  const answer = await callback(new Request(`https://x.test/api/callback?code=c&state=${state}`, { headers: { cookie: start.headers.get('set-cookie').split(';')[0] } }), env, mal);
  const html = await answer.text();
  const csp = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url))).headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
  await page.route('**/api/callback?**', (r) => r.fulfill({ contentType: 'text/html', headers: { 'content-security-policy': csp }, body: html }));
  const script = page.waitForResponse('**/app-return.js');
  await page.goto('/api/callback?code=c&state=s', { waitUntil: 'commit' }); // the page moves on to the app at once
  expect((await script).status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Logged in' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open Tier List' })).toHaveAttribute('href', /^com\.myanimetierlist\.app:\/\/login\?code=[\w-]+$/);
});

test('android app: episode alerts are asked for, then planned for the shows being watched', async ({ page }) => {
  const ws = workspace(6);
  const list = Object.values(ws.lists)[0];
  Object.assign(list.items['1'], { status: 'watching', progress: 3, episodes: 12 });
  await asAndroidApp(page, '3');
  await seed(page, ws);
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { query, variables } = r.request().postDataJSON();
    if (query.includes('nextAiringEpisode') && query.includes('idMal_in')) {
      return r.fulfill({ json: { data: { Page: { media: [{ idMal: 1, episodes: 12, nextAiringEpisode: { episode: 4, airingAt: Math.floor(Date.now() / 1000) + 3 * 3600 } }] } } } });
    }
    return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: [] }, Media: null } } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByLabel(/Tell me when a new episode/).click();
  await expect(settings.getByLabel(/Tell me when a new episode/)).toBeChecked();
  await expect.poll(() => calls(page)).toContainEqual(['LocalNotifications', 'requestPermissions', {}]);
  await expect.poll(async () => (await calls(page)).find(([plugin, method]) => plugin === 'LocalNotifications' && method === 'schedule' && true)).toBeTruthy();
  const scheduled = (await calls(page)).filter(([plugin, method]) => plugin === 'LocalNotifications' && method === 'schedule').at(-1)[2].notifications;
  expect(scheduled[0]).toMatchObject({ id: 10, title: 'Show 1', body: 'Episode 4 is out now' });
});

test('episode alerts: the website says they come with the phone app, and older apps do too', async ({ page }) => {
  await seed(page, workspace(6));
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
  await expect(page.getByRole('dialog', { name: 'Settings' })).toContainText('Alerts are sent by the MyAnimeTierList phone app');
});
