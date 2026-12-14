import { expect, nav, overflow, pool, seed, test, tier, workspace } from './helpers.js';

test('drag, tap, undo and persistence', async ({ page }) => {
  await seed(page, workspace(5, { pooled: 5 }));
  await page.goto('/');
  await pool(page).locator('.card').first().dragTo(tier(page, 'S'));
  await expect(tier(page, 'S').locator('.card')).toHaveCount(1);
  await tier(page, 'S').locator('.card').focus();
  await page.keyboard.press('s');
  await tier(page, 'B').click();
  await expect(tier(page, 'B').locator('.card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(tier(page, 'S').locator('.card')).toHaveCount(1);
  await page.reload();
  await expect(tier(page, 'S').locator('.card')).toHaveCount(1);
});

test('keyboard moves, shortcuts dialog and focus return', async ({ page }) => {
  await seed(page, workspace(3, { pooled: 3 }));
  await page.goto('/');
  await pool(page).locator('.card').first().focus();
  await page.keyboard.press('2');
  await expect(tier(page, 'A').locator('.card')).toBeFocused();
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog')).toContainText('Undo');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(tier(page, 'A').locator('.card')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toContainText('Show 1');
});

test('3000 shows load and move quickly', async ({ page }) => {
  await seed(page, workspace(3000, { pooled: 600 }));
  let start = Date.now();
  await page.goto('/');
  await expect(page.getByText('3000 anime')).toBeVisible();
  const load = Date.now() - start;
  await pool(page).locator('.card').first().focus();
  start = Date.now();
  await page.keyboard.press('1');
  await expect(page.getByRole('heading', { name: 'Unranked (599)' })).toBeVisible();
  const move = Date.now() - start;
  test.info().annotations.push({ type: 'timing', description: `load ${load} ms, move ${move} ms` });
  console.log(`3000 shows: load ${load} ms, move ${move} ms`);
  expect(load).toBeLessThan(8000);
  expect(move).toBeLessThan(3000);
});

for (const [count, width] of [[400, 1280], [5000, 1280], [400, 390], [5000, 390]]) {
  test(`statistics with ${count} shows at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await seed(page, workspace(count));
    await page.goto('/');
    await nav(page, 'Statistics');
    await expect(page.getByRole('heading', { name: 'Anime per tier' })).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.getByTitle('Show S in the Library').first().click();
    await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible();
  });
}

test('no section overflows at common widths', async ({ page }) => {
  await seed(page, workspace(40));
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    for (const name of ['Editor', 'Library', 'Statistics', 'For you', 'Seasonal', 'Play', 'My Lists']) {
      await nav(page, name);
      await expect(page.locator('main')).not.toContainText('Loading…');
      expect(await overflow(page), `${name} at ${width}px`).toBeLessThanOrEqual(0);
    }
  }
});

test('seasonal navigation', async ({ page }) => {
  await page.goto('/');
  await nav(page, 'Seasonal');
  const season = await page.getByLabel('Season', { exact: true }).inputValue();
  const year = await page.getByLabel('Year', { exact: true }).inputValue();
  await expect(page.getByRole('heading', { name: `${season} ${year} #1` })).toBeVisible();
  await page.getByRole('button', { name: '← Previous' }).click();
  await expect(page.getByRole('heading', { name: `${season} ${year} #1` })).toHaveCount(0);
  await page.getByRole('button', { name: 'Current season' }).click();
  await expect(page.getByRole('heading', { name: `${season} ${year} #1` })).toBeVisible();
});

test('tournament: stop, resume after reload, review and apply', async ({ page }) => {
  await seed(page, workspace(6, { pooled: 6 }));
  await page.goto('/');
  await nav(page, 'Play');
  await page.getByRole('button', { name: 'Start' }).click();
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft');
  await page.getByRole('button', { name: 'Stop' }).click();
  await page.reload();
  await nav(page, 'Play');
  await expect(page.getByText(/^4 of about/)).toBeVisible();
  await page.getByRole('button', { name: 'Resume' }).click();
  await page.keyboard.press('ArrowRight');
  await page.getByRole('button', { name: 'Review results' }).first().click();
  await page.getByRole('button', { name: 'Apply to my board' }).click();
  await nav(page, 'Editor');
  await expect(pool(page).locator('.card')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(pool(page).locator('.card')).toHaveCount(6);
});

test('swipe: drag, undo and skipped', async ({ page }) => {
  await page.goto('/');
  await nav(page, 'Play');
  await page.getByRole('button', { name: 'Swipe discovery' }).click();
  const card = page.locator('article.swipe');
  const drag = async (by) => {
    const box = await card.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + 30);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + by, box.y + 30, { steps: 8 });
    await page.mouse.up();
  };
  const first = await card.getByRole('heading').textContent();
  await drag(-200);
  await expect(card.getByRole('heading')).not.toHaveText(first);
  await page.getByRole('button', { name: 'Undo last swipe' }).click();
  await expect(card.getByRole('heading')).toHaveText(first);
  await drag(200);
  await expect(card.getByRole('heading')).not.toHaveText(first);
  const second = await card.getByRole('heading').textContent();
  await page.getByRole('button', { name: '✕ Skip' }).click();
  await page.getByRole('button', { name: 'Skipped (1)' }).click();
  await expect(page.locator('main')).toContainText(second);
  await page.getByRole('button', { name: 'Bring back' }).click();
  await expect(page.locator('main')).toContainText('Nothing skipped.');
});

test('Wrapped image downloads as a PNG', async ({ page }) => {
  await seed(page, workspace(12));
  await page.goto('/');
  await nav(page, 'Play');
  await page.getByRole('button', { name: 'Anime Wrapped' }).click();
  await page.getByLabel('Year', { exact: true }).selectOption(String(new Date().getFullYear()));
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save as image' }).click()]);
  expect(download.suggestedFilename()).toBe('anime-wrapped.png');
  const stream = await download.createReadStream();
  const head = (await stream[Symbol.asyncIterator]().next()).value.subarray(0, 4);
  expect([...head]).toEqual([0x89, 0x50, 0x4e, 0x47]);
});

test('sync badge: saved, failed, offline and recovered', async ({ page, context }) => {
  let status = 200;
  let rev = 0;
  await page.route('**/api/me', (r) => r.fulfill({ json: { id: 7, name: 'tester' } }));
  await page.route('**/api/tierlist', (r) => {
    if (status === 0) return r.abort('internetdisconnected');
    if (r.request().method() === 'GET') return r.fulfill({ status: 404, json: {} });
    return r.fulfill(status === 200 ? { json: { rev: ++rev } } : { status, json: { error: 'storage unavailable' } });
  });
  await seed(page, workspace(3, { pooled: 3 }), 7);
  await page.goto('/');
  const badge = page.locator('.sync');
  await expect(badge).toHaveText('Saved to your account');
  status = 502;
  await page.getByRole('button', { name: '+ Add tier' }).click();
  await expect(badge).toContainText('Couldn’t save (storage unavailable)');
  status = 0;
  await page.getByRole('button', { name: '+ Add tier' }).click();
  await expect(badge).toContainText('Offline');
  status = 200;
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(badge).toHaveText('Saved to your account');
});

test('logged in: the list loads by itself, keeps removals, and drags from the docked tray without scrolling', async ({ page }) => {
  const items = Array.from({ length: 60 }, (_, i) => ({ id: String(1000 + i), title: `Mal ${i}`, status: 'completed', score: 8 }));
  await page.route('**/api/me', (r) => r.fulfill({ json: { id: 7, name: 'tester' } }));
  await page.route('**/api/tierlist', (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 404, json: {} }) : r.fulfill({ json: { rev: 1 } })));
  await page.route('**/api/mal?**', (r) => r.fulfill({ json: { items, next: null } }));
  await page.goto('/');
  await expect(page.getByText('60 anime')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load list' })).toHaveCount(0);

  expect(await page.evaluate(() => scrollY)).toBe(0);
  await pool(page).locator('.card').first().dragTo(tier(page, 'S'));
  await expect(tier(page, 'S').locator('.card')).toHaveCount(1);

  await pool(page).locator('.card').first().click({ button: 'right' });
  await page.getByRole('group', { name: 'Place the picked show' }).getByRole('button', { name: 'B', exact: true }).click();
  await expect(tier(page, 'B').locator('.card')).toHaveCount(1);

  await page.getByRole('button', { name: '⚙ Settings' }).click();
  await page.getByRole('button', { name: 'Clear list' }).first().click();
  await page.getByRole('dialog', { name: 'Clear list?' }).getByRole('button', { name: 'Clear list' }).click();
  await page.reload();
  await expect(page.getByText('0 anime')).toBeVisible();
  await page.getByRole('button', { name: '⚙ Settings' }).click();
  await page.getByRole('button', { name: 'Bring back 60 removed' }).click();
  await page.getByRole('button', { name: 'Load now' }).click();
  await expect(page.getByText('60 anime')).toBeVisible();
});
