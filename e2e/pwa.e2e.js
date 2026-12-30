import { expect, seed, test, workspace } from './helpers.js';

// A synthetic version of the event Chrome and Edge send when the site can be installed.
const offerInstall = (page) => page.evaluate(() => {
  const event = new Event('beforeinstallprompt', { cancelable: true });
  event.prompt = () => { window.prompted = (window.prompted ?? 0) + 1; return Promise.resolve(); };
  event.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' });
  window.dispatchEvent(event);
  return event.defaultPrevented;
});

test('install: the manifest is linked, and its icons are real PNGs of the stated sizes', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = await (await request.get(href)).json();
  expect(manifest).toMatchObject({ name: 'MyAnimeTierList', start_url: '/', scope: '/', display: 'standalone' });
  const purposes = new Set(manifest.icons.map((i) => i.purpose));
  expect([...purposes].sort()).toEqual(['any', 'maskable']);
  for (const icon of [...manifest.icons, { src: await page.locator('link[rel="apple-touch-icon"]').getAttribute('href'), sizes: '180x180' }]) {
    const res = await request.get(icon.src);
    expect(res.headers()['content-type']).toContain('image/png');
    const body = await res.body();
    const [w, h] = [body.readUInt32BE(16), body.readUInt32BE(20)]; // the PNG header's width and height
    expect(`${w}x${h}`).toBe(icon.sizes);
  }
});

test('install: the Install button opens the browser prompt, from the account menu and Settings', async ({ page }) => {
  await seed(page, workspace(6));
  await page.goto('/');
  await page.getByRole('button', { name: 'Account' }).first().click();
  await expect(page.getByRole('menuitem', { name: 'Install app' })).toHaveCount(0); // nothing to offer yet
  await page.keyboard.press('Escape');

  expect(await offerInstall(page)).toBe(true); // kept for later, not shown by the browser at once
  await page.getByRole('button', { name: 'Account' }).first().click();
  await page.getByRole('menuitem', { name: 'Install app' }).click();
  expect(await page.evaluate(() => window.prompted)).toBe(1);

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('article', { name: 'Settings' }).getByText('Installed on this device')).toBeVisible();
});

test('install: Settings shows the Install button while the browser offers it', async ({ page }) => {
  await seed(page, workspace(6));
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const settings = page.getByRole('article', { name: 'Settings' });
  await expect(settings.getByText('In Chrome or Edge, use Install')).toBeVisible();
  await offerInstall(page);
  await settings.getByRole('button', { name: 'Install app' }).click();
  expect(await page.evaluate(() => window.prompted)).toBe(1);
  await expect(page.getByText('Installed', { exact: true })).toBeVisible();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('install: the More sheet has Install app once the browser offers it', async ({ page }) => {
    await seed(page, workspace(6));
    await page.goto('/');
    const bar = page.getByRole('navigation');
    await bar.getByRole('button', { name: 'More' }).click();
    await expect(page.getByRole('dialog', { name: 'More' }).getByRole('button', { name: 'Install app' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await offerInstall(page);
    await bar.getByRole('button', { name: 'More' }).click();
    await page.getByRole('dialog', { name: 'More' }).getByRole('button', { name: 'Install app' }).click();
    expect(await page.evaluate(() => window.prompted)).toBe(1);
  });
});

test.describe('with the service worker', () => {
  test.use({ serviceWorkers: 'allow' });

  test('install: the app opens again without a connection', async ({ page, context }) => {
    await seed(page, workspace(6));
    await page.goto('/');
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.reload(); // now the worker answers, and keeps what this visit loads
    await expect(page.locator('main')).toBeVisible();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('navigation')).toBeVisible();
    await expect(page.getByText('Show 1', { exact: true }).first()).toBeVisible();
    await context.setOffline(false);
  });
});

test('a logged-in list opens at once: before the server answers, and without a connection', async ({ page }) => {
  await page.route('**/api/me', (r) => r.fulfill({ json: { id: 7, name: 'tester' } }));
  await page.route('**/api/mal?**', (r) => r.fulfill({ json: { items: [], next: null } }));
  await seed(page, workspace(6), 7);
  await page.goto('/');
  await expect(page.getByText('6 anime')).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('atl:me'))).toContain('tester');

  const asked = [];
  page.on('request', (r) => { if (/\/api\/(tierlist|mal)/.test(r.url())) asked.push(r.url()); });
  let answer;
  await page.route('**/api/me', async (r) => { asked.length = 0; await new Promise((done) => { answer = done; }); await r.abort(); }); // the page before the reload no longer counts
  await page.reload();
  await expect(page.getByText('6 anime')).toBeVisible();
  expect(asked).toEqual([]); // nothing is asked for the account before the login is confirmed
  answer();
  await expect(page.getByText(/^Offline/)).toBeVisible();
  await expect(page.getByText('6 anime')).toBeVisible();

  await page.route('**/api/me', (r) => r.fulfill({ status: 401, json: { error: 'not logged in' } })); // the login ran out
  await page.evaluate(() => localStorage.removeItem('atl:guest'));
  await page.addInitScript(() => localStorage.removeItem('atl:guest'));
  await page.reload();
  await expect(page.getByRole('button', { name: 'Log in with MyAnimeList' })).toBeVisible();
});
