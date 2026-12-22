import { expect, seed, test, workspace } from './helpers.js';

const saved = (n) => {
  const ws = workspace(4);
  for (let i = 1; i <= n; i++) ws.watchlist[String(900 + i)] = { id: String(900 + i), title: `Queued ${i}`, format: 'TV', year: 2024, en: true, at: Date.now() };
  return ws;
};

test('up next: line up shows from Plan to Watch, reorder, start one, and it is kept', async ({ page }) => {
  await seed(page, saved(4));
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button', { name: 'Library' }).click();
  const panel = page.getByRole('region', { name: 'Up next' });
  await expect(panel.getByText('Line up the shows')).toBeVisible();
  await panel.getByRole('button', { name: /Add from Plan to Watch/ }).click();
  const picker = page.getByRole('dialog', { name: 'Add to Up next' });
  await picker.getByRole('checkbox').nth(2).check(); // Queued 3
  await picker.getByRole('checkbox').nth(0).check(); // Queued 1
  await picker.getByRole('button', { name: /^Add/ }).click();
  const names = () => panel.locator('.queue-name strong').allTextContents();
  expect(await names()).toEqual(['Queued 3', 'Queued 1']); // in the order they were ticked
  await panel.getByRole('button', { name: 'Move Queued 3 down' }).click();
  expect(await names()).toEqual(['Queued 1', 'Queued 3']);
  await panel.getByRole('button', { name: 'Move Queued 3 up' }).click();
  expect(await names()).toEqual(['Queued 3', 'Queued 1']);
  await expect(panel.getByRole('button', { name: 'Move Queued 3 up' })).toBeDisabled();
  await page.reload();
  await page.getByRole('navigation').getByRole('button', { name: 'Library' }).click();
  await expect.poll(names).toEqual(['Queued 3', 'Queued 1']); // saved with the preferences
  expect(await page.evaluate(() => localStorage.getItem('atl:queue'))).toBe('["903","901"]');
  await panel.getByRole('button', { name: 'Take Queued 1 off Up next' }).click();
  expect(await names()).toEqual(['Queued 3']);
  await panel.getByRole('button', { name: 'Start watching Queued 3' }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Editor' }).click();
  await expect(page.getByRole('article', { name: 'Queued 3' })).toBeVisible(); // now in Currently watching
  await expect(page.getByRole('region', { name: 'Up next' })).toHaveCount(0); // not shown in the Editor
  expect(await page.evaluate(() => localStorage.getItem('atl:queue'))).toBe('["903"]'); // the stale id is dropped on the next change only
});

test('up next: a show leaving Plan to Watch leaves the queue, and details can queue it', async ({ page }) => {
  await seed(page, saved(2));
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button', { name: 'Library' }).click();
  await page.getByRole('button', { name: /Queued 2/ }).first().click();
  const dialog = page.getByRole('dialog', { name: /Queued 2/ });
  await dialog.getByRole('button', { name: 'Add to Up next' }).click();
  await expect(dialog.getByRole('button', { name: 'In Up next' })).toBeVisible();
  await dialog.getByRole('button', { name: 'In Up next' }).click();
  await expect(dialog.getByRole('button', { name: 'Add to Up next' })).toBeVisible();
});
