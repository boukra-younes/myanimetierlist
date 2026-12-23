import { expect, seed, test, workspace } from './helpers.js';

const saved = (n) => {
  const ws = workspace(4);
  for (let i = 1; i <= n; i++) ws.watchlist[String(900 + i)] = { id: String(900 + i), title: `Queued ${i}`, format: 'TV', year: 2024, en: true, at: Date.now() };
  return ws;
};

const EXTRA = {
  901: { genres: ['Drama'], episodes: 12, duration: 24, anilistScore: 80 },
  902: { genres: ['Action'], episodes: 1, duration: 100, anilistScore: 70, format: 'MOVIE' },
  903: { genres: ['Drama'], episodes: 60, duration: 24, anilistScore: 75 },
  904: { genres: ['Comedy'], episodes: 24, duration: 24, anilistScore: 60 },
};
/** Lengths, scores and links of the planned shows: 903 follows 901. */
async function facts(page) {
  await page.route('**/api/anime?cards=**', (r) => r.fulfill({ json: { c: Object.fromEntries(new URL(r.request().url()).searchParams.get('cards').split(',').map((id) => [id, { id, title: `Show ${id}`, year: 2024, format: 'TV', airing: 'FINISHED', ...EXTRA[id] }])), missing: [] } }));
  await page.route('**/api/anime?graph=**', (r) => r.fulfill({ json: { g: Object.fromEntries(new URL(r.request().url()).searchParams.get('graph').split(',').map((id) => [id, { f: 'TV', e: id === '903' ? [['PREQUEL', '901', 'TV']] : id === '901' ? [['SEQUEL', '903', 'TV']] : [] }])) } }));
}
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('atl:queue') ?? '[]'));
const library = async (page) => { await page.goto('/#library'); return page.getByRole('region', { name: 'Up next' }); };

test('up next: tap covers in the picker, reorder, start one, and it is kept', async ({ page }) => {
  await seed(page, saved(4));
  const panel = await library(page);
  await expect(panel.getByText('Line up the shows')).toBeVisible();
  await panel.getByRole('button', { name: /Add from Plan to Watch/ }).click();
  const picker = page.getByRole('dialog', { name: 'Add to Up next' });
  await picker.getByRole('button', { name: 'Line up Queued 3' }).click();
  await picker.getByRole('button', { name: 'Line up Queued 1' }).click();
  await picker.getByRole('button', { name: 'Line up Queued 2' }).click();
  await expect(picker.getByRole('button', { name: 'Take Queued 2 off Up next' })).toHaveText(/3/); // its place, on the cover
  await picker.getByRole('button', { name: 'Take Queued 2 off Up next' }).click();
  await expect(picker.getByText('2 lined up')).toBeVisible();
  expect(await picker.evaluate((d) => d.scrollWidth - d.clientWidth)).toBe(0);
  expect(await stored(page)).toEqual(['903', '901']); // saved already, before Done
  await picker.getByRole('button', { name: 'Done' }).click();
  await expect(picker).toHaveCount(0);
  const names = () => panel.locator('.queue-name strong').allTextContents();
  const more = async (title, what) => { await panel.getByRole('button', { name: `More for ${title}` }).click(); await page.getByRole('menuitem', { name: what }).click(); };
  expect(await names()).toEqual(['Queued 3', 'Queued 1']); // in the order they were tapped
  await more('Queued 3', 'Move down');
  await expect.poll(names).toEqual(['Queued 1', 'Queued 3']);
  await more('Queued 3', 'Watch this first');
  await expect.poll(names).toEqual(['Queued 3', 'Queued 1']);
  await expect.poll(() => page.evaluate(() => !history.state?.dialog)).toBe(true);
  await page.reload();
  await expect.poll(names).toEqual(['Queued 3', 'Queued 1']); // saved with the preferences
  expect(await stored(page)).toEqual(['903', '901']);
  await more('Queued 1', 'Take off Up next');
  await expect.poll(names).toEqual(['Queued 3']);
  await panel.getByRole('button', { name: 'Start watching Queued 3' }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Editor' }).click();
  await expect(page.getByRole('article', { name: 'Queued 3' })).toBeVisible(); // now in Currently watching
  await expect(page.getByRole('region', { name: 'Up next' })).toHaveCount(0); // not shown in the Editor
  expect(await stored(page)).toEqual(['903']); // the stale id is dropped on the next change only
});

test('up next picker: filters by time, suggests, says what comes first, and opens details on top', async ({ page }) => {
  await seed(page, saved(4));
  await facts(page);
  const panel = await library(page);
  await expect(panel.getByRole('list', { name: 'Ideas from Plan to Watch' }).getByRole('listitem')).toHaveCount(3); // not 903: 901 comes first
  await panel.getByRole('button', { name: /Add from Plan to Watch/ }).click();
  const picker = page.getByRole('dialog', { name: 'Add to Up next' });
  const covers = picker.getByRole('list', { name: 'Plan to Watch shows' }).getByRole('listitem');
  await expect(covers).toHaveCount(4);
  await expect(covers.filter({ hasText: 'Queued 3' })).toContainText('Comes after Queued 1');
  await expect(covers.filter({ hasText: 'Queued 3' })).toContainText('28h 48m · 2 seasons'); // next to its own 24h
  await expect(covers.filter({ hasText: 'Queued 4' })).not.toContainText('seasons');
  // How much time there is.
  await picker.getByRole('button', { name: 'An evening' }).click();
  await expect(covers).toHaveCount(1);
  await expect(covers).toContainText('1h 40m');
  await picker.getByRole('button', { name: 'Clear' }).click();
  await picker.getByLabel('Genre').selectOption('Drama');
  await expect(covers).toHaveCount(2);
  await picker.getByLabel('Genre').selectOption('');
  await picker.getByLabel('Sort').selectOption('short');
  await expect(covers.first()).toContainText('Queued 2');
  // The suggestion can be swapped, and never repeats at once.
  const idea = picker.getByRole('region', { name: 'Suggestion' });
  const title = () => idea.locator('strong').textContent();
  const first = await title();
  await idea.getByRole('button', { name: 'Another' }).click();
  await expect.poll(title).not.toBe(first);
  // A later part: the earlier one can be put in front of it.
  await picker.getByRole('button', { name: 'Line up Queued 3' }).click();
  await expect(picker.getByText('Queued 1 comes first and is in your Plan to Watch.')).toBeVisible();
  await picker.getByRole('button', { name: 'Add it before' }).click();
  await expect.poll(() => stored(page)).toEqual(['901', '903']);
  await expect(picker.getByText(/2 lined up/)).toBeVisible();
  await expect(picker.locator('.tray').getByText(/28h 48m/)).toBeVisible();
  // Details open over the picker; closing them returns to it.
  await covers.first().getByRole('button', { name: 'Details of Queued 2' }).click();
  const details = page.getByRole('dialog', { name: /Queued 2/ });
  await expect(details).toBeVisible();
  await expect.poll(() => details.evaluate((d) => d.contains(document.activeElement))).toBe(true); // it has the keyboard now
  await page.keyboard.press('Escape');
  await expect(details).toHaveCount(0);
  await expect(picker).toBeVisible();
  await picker.getByLabel('Search Plan to Watch').fill('queued 4');
  await expect(covers).toHaveCount(1);
  await page.goBack(); // Back closes the picker, not the page
  await expect(picker).toHaveCount(0);
  await expect(panel).toBeVisible();
});

test('up next: drag a row to another place, or onto the big card to watch it first', async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('atl:queue')) localStorage.setItem('atl:queue', '["901","902","903","904"]'); });
  await seed(page, saved(4));
  await facts(page);
  const panel = await library(page);
  const names = () => panel.locator('.queue-name strong').allTextContents();
  await expect.poll(names).toEqual(['Queued 1', 'Queued 2', 'Queued 3', 'Queued 4']);
  await expect(panel.locator('.queue-first')).toContainText('28h 48m both seasons');
  await expect(panel.locator('.queue-first').getByTitle(/Show 903: 24h/)).toBeVisible();
  const drag = async (title, target) => {
    const from = await panel.getByRole('button', { name: `Drag ${title} to another place` }).boundingBox();
    const to = await target.boundingBox();
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + 30, to.y + to.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await drag('Queued 4', panel.getByRole('listitem').filter({ hasText: 'Queued 2' }));
  await expect.poll(names).toEqual(['Queued 1', 'Queued 4', 'Queued 2', 'Queued 3']);
  await drag('Queued 3', panel.locator('.queue-first'));
  await expect.poll(names).toEqual(['Queued 3', 'Queued 1', 'Queued 4', 'Queued 2']);
  await panel.getByRole('button', { name: 'Drag Queued 1 to another place' }).focus(); // and with the keyboard
  await page.keyboard.press('Space');
  await page.waitForTimeout(150);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(150);
  await page.keyboard.press('Space');
  await expect.poll(names).toEqual(['Queued 3', 'Queued 4', 'Queued 1', 'Queued 2']);
  expect(await stored(page)).toEqual(['903', '904', '901', '902']);
});

test('up next: a show leaving Plan to Watch leaves the queue, and details can queue it', async ({ page }) => {
  await seed(page, saved(2));
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button', { name: 'Library' }).click();
  await page.getByRole('button', { name: 'Details of Queued 2' }).first().click();
  const dialog = page.getByRole('dialog', { name: /Queued 2/ });
  await dialog.getByRole('button', { name: 'Add to Up next' }).click();
  await expect(dialog.getByRole('button', { name: 'In Up next' })).toBeVisible();
  await dialog.getByRole('button', { name: 'In Up next' }).click();
  await expect(dialog.getByRole('button', { name: 'Add to Up next' })).toBeVisible();
});

test('up next picker fits a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await seed(page, saved(4));
  await facts(page);
  const panel = await library(page);
  await panel.getByRole('button', { name: /Add from Plan to Watch/ }).click();
  const picker = page.getByRole('dialog', { name: 'Add to Up next' });
  await picker.getByRole('button', { name: 'Line up Queued 3' }).click(); // with the offer to put Queued 1 before it
  await expect(picker.getByRole('button', { name: 'Add it before' })).toBeInViewport();
  await expect(picker.getByRole('button', { name: 'Done' })).toBeInViewport();
  expect(await picker.evaluate((d) => [d.clientWidth, d.scrollWidth])).toEqual([320, 320]);
});

test('details show the watch time of all seasons next to the show\'s own', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('atl:queue', '["903"]'));
  await seed(page, saved(4));
  await facts(page);
  const panel = await library(page);
  await panel.getByRole('button', { name: 'Details of Queued 3' }).click();
  await expect(page.getByRole('dialog', { name: /Queued 3/ }).getByLabel('Binge time of both seasons: 28h 48m')).toBeVisible();
});

test('up next never suggests a sequel before the part that comes first is finished', async ({ page }) => {
  const ws = saved(4);
  await facts(page);
  // The links come late: until then nothing may be suggested.
  let answer;
  const wait = new Promise((r) => { answer = r; });
  await page.route('**/api/anime?graph=**', async (r) => { await wait; await r.fallback(); });
  await seed(page, ws);
  const panel = await library(page);
  await panel.getByRole('button', { name: /Add from Plan to Watch/ }).click();
  const picker = page.getByRole('dialog', { name: 'Add to Up next' });
  await expect(picker.getByRole('button', { name: 'Line up Queued 3' })).toBeVisible();
  await expect(picker.getByRole('button', { name: 'Another' })).toHaveCount(0);
  answer();
  const another = picker.getByRole('button', { name: 'Another' });
  await expect(another).toBeVisible();
  const suggested = new Set();
  for (let i = 0; i < 8; i++) {
    suggested.add(await picker.getByRole('region', { name: 'Suggestion' }).locator('strong').textContent());
    await another.click();
  }
  expect([...suggested].sort()).toEqual(['Queued 1', 'Queued 2', 'Queued 4']); // 3 follows 1
});
