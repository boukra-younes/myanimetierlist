import { expect, seed, test, workspace } from './helpers.js';

test('AniList: coming back with a token connects it, hides the token, and disconnect forgets it', async ({ page }) => {
  await seed(page, workspace(3));
  await page.goto('/#access_token=tok123&token_type=Bearer&expires_in=31536000');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('atl:anilist-token'))).toBe('tok123');
  expect(page.url()).not.toContain('access_token');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dlg = page.getByRole('dialog', { name: 'Settings' });
  await expect(dlg).toContainText('Connected. Status, score and episodes');
  await dlg.getByRole('button', { name: 'Disconnect' }).click();
  await expect(dlg.getByRole('button', { name: 'Connect AniList' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('atl:anilist-token'))).toBeNull();
});
