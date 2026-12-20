// Statistics: Year in review, with a picture to save.
import { test, expect, workspace, seed, nav } from './helpers.js';

test('year in review shows the year and saves a picture', async ({ page }) => {
  const ws = workspace(8);
  const year = new Date().getFullYear();
  Object.values(Object.values(ws.lists)[0].items).forEach((it, n) => { it.finished = `${n % 2 ? year : year - 1}-0${(n % 9) + 1}-10`; it.episodes = 12; });
  await seed(page, ws);
  await page.goto('/');
  await nav(page, 'Statistics');
  await page.getByRole('button', { name: 'Year in review' }).click();
  await expect(page.locator('.yr-year')).toHaveText(String(year));
  await expect(page.locator('.yr-hero')).toContainText('Shows finished4');
  await expect(page.getByRole('list', { name: `Best of ${year}` }).getByRole('button')).toHaveCount(4);
  await page.getByRole('combobox', { name: 'Year' }).selectOption(String(year - 1));
  await expect(page.locator('.yr-year')).toHaveText(String(year - 1));
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save as picture' }).click();
  expect((await download).suggestedFilename()).toBe(`anime-${year - 1}.png`);
});
