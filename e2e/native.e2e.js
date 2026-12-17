import { expect, nav, seed, test, workspace } from './helpers.js';

// Inside the Android app, Capacitor's native side adds `androidBridge` and the plugin list before the page loads, and
// plugin calls go through nativePromise and nativeCallback. This stands in for it and records the calls.
const asAndroidApp = (page) => page.addInitScript(() => {
  window.nativeCalls = [];
  window.nativeListeners = {};
  window.androidBridge = { postMessage() {} };
  window.Capacitor = {
    PluginHeaders: [
      { name: 'Browser', methods: [{ name: 'open', rtype: 'promise' }] },
      { name: 'App', methods: [{ name: 'addListener', rtype: 'callback' }, { name: 'removeListener', rtype: 'promise' }, { name: 'minimizeApp', rtype: 'promise' }] },
    ],
    nativePromise(plugin, method, options) { window.nativeCalls.push([plugin, method, options ?? {}]); return Promise.resolve({}); },
    nativeCallback(plugin, method, options, callback) {
      if (method === 'addListener') window.nativeListeners[options.eventName] = callback;
      return 'callback-1';
    },
  };
});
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
  await expect(page.getByRole('button', { name: 'Install app' })).toHaveCount(0);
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
