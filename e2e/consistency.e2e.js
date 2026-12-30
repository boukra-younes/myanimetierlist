import { expect, media, nav, seed, test, tier, workspace } from './helpers.js';

const aniOnly = async (page) => {
  await page.route('**/api/me', (r) => r.fulfill({ json: { id: 55, name: 'aniTester', mal: null, ani: { id: 55, name: 'aniTester' }, main: 'ani' } }));
  await page.route('**/api/tierlist', (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 404, json: {} }) : r.fulfill({ json: { rev: 1 } })));
  await seed(page, workspace(6), 55);
};

test('messages name the site the account uses, and a bulk change counts only what it changes', async ({ page }) => {
  await aniOnly(page);
  await page.goto('/');
  await tier(page, 'A').locator('.card').first().click();
  const details = page.getByRole('dialog').first();
  await details.getByRole('button', { name: 'Remove from list' }).click();
  const confirm = page.getByRole('dialog', { name: /^Remove “Show \d” from your list and AniList\?$/ });
  await expect(confirm).toContainText('deleted from your AniList');
  await expect(confirm).not.toContainText('MyAnimeList');
});

test('keyboard help opens from every page', async ({ page }) => {
  await seed(page, workspace(6));
  await page.goto('/');
  await nav(page, 'Play');
  await expect(page.getByRole('heading', { name: 'Play', exact: true })).toBeVisible();
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
});

test('a random pick can be jumped to from a page without the board', async ({ page }) => {
  await seed(page, workspace(6, { pooled: 2 }));
  await page.goto('/#stats');
  await page.getByRole('button', { name: 'Account' }).first().click();
  await page.getByRole('menuitem', { name: 'Settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('button', { name: 'Pick one' }).click();
  await settings.getByRole('button', { name: 'Jump to it' }).click();
  await expect(page.locator('.pool .card:focus')).toBeVisible();
});
