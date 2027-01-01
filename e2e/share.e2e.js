import { expect, nav, seed, test, workspace } from './helpers.js';

const png = async (download) => {
  const stream = await download.createReadStream();
  const bytes = (await stream[Symbol.asyncIterator]().next()).value;
  return { head: [...bytes.subarray(0, 4)], width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
};

test('save as image: the tier list and both wallpapers come out as PNGs of the right size, in the chosen theme', async ({ page }) => {
  await seed(page, workspace(30));
  await page.goto('/');
  await page.getByRole('button', { name: 'Save image' }).click();
  const dialog = page.getByRole('article', { name: 'Share' });
  await expect(dialog.getByRole('img', { name: /Preview of the tier list/ })).toBeVisible();

  let [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Save image' }).click()]);
  expect(download.suggestedFilename()).toBe('tier-list.png');
  let shot = await png(download);
  expect(shot.head).toEqual([0x89, 0x50, 0x4e, 0x47]);
  expect(shot.width).toBe(1600);

  await dialog.getByRole('button', { name: 'Neon theme' }).click();
  await expect(dialog.getByRole('button', { name: 'Neon theme' })).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: 'Phone wallpaper' }).click();
  await expect(dialog.getByRole('img', { name: /Preview of the phone wallpaper/ })).toBeVisible();
  [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Save image' }).click()]);
  shot = await png(download);
  expect([shot.width, shot.height]).toEqual([1170, 2532]);

  await dialog.getByRole('button', { name: 'Desktop wallpaper' }).click();
  await expect(dialog.getByRole('img', { name: /Preview of the desktop wallpaper/ })).toBeVisible();
  [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Save image' }).click()]);
  shot = await png(download);
  expect([shot.width, shot.height]).toEqual([1920, 1080]);

  // The choices are kept.
  await page.reload();
  await page.getByRole('button', { name: 'Save image' }).click();
  await expect(page.getByRole('article', { name: 'Share' }).getByRole('button', { name: 'Neon theme' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('article', { name: 'Share' }).getByRole('button', { name: 'Desktop wallpaper' })).toHaveAttribute('aria-pressed', 'true');
});

test('anime wrapped: this year is a running tally', async ({ page }) => {
  await seed(page, workspace(12));
  await page.goto('/');
  await nav(page, 'Play');
  await page.getByRole('button', { name: 'Anime Wrapped' }).click();
  // In January it opens with the year before, so the year is chosen here.
  await page.getByLabel('Year', { exact: true }).selectOption(String(new Date().getFullYear()));
  await expect(page.getByText(/A running tally of \d{4}/)).toBeVisible();
  await page.getByLabel('Year', { exact: true }).selectOption(String(new Date().getFullYear() - 1));
  await expect(page.getByText(/A running tally of/)).toHaveCount(0);
});
