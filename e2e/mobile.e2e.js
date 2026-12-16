import { expect, nav, overflow, seed, test, workspace } from './helpers.js';

test('phone: five tabs, the rest behind More, and the title follows the section', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, workspace(10));
  await page.goto('/');
  const bar = page.getByRole('navigation');
  const tabs = await bar.getByRole('button').evaluateAll((bs) => bs.filter((b) => b.offsetParent && !b.classList.contains('avatar')).map((b) => b.textContent.trim()));
  expect(tabs).toEqual(['Editor', 'Library', 'For you', 'Discover', 'More']);
  await expect(page.locator('.top-title')).toHaveText('Tier list');
  await bar.getByRole('button', { name: 'More' }).click();
  const sheet = page.getByRole('dialog', { name: 'More' });
  for (const name of ['Statistics', 'Seasonal', 'Play', 'Profile', 'Settings', 'Shortcuts']) await expect(sheet.getByRole('button', { name })).toBeVisible();
  await sheet.getByRole('button', { name: 'Statistics' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.locator('.top-title')).toHaveText('Statistics');
  await expect(bar.getByRole('button', { name: 'More' })).toHaveAttribute('aria-current', 'page');
  await nav(page, 'Play');
  await expect(page.locator('.top-title')).toHaveText('Play');
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  // The bar stays at the bottom edge and above the safe area.
  const box = await bar.boundingBox();
  expect(Math.round(box.y + box.height)).toBe(844);
});

test('phone: dialogs rise from the bottom as sheets', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, workspace(10));
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button', { name: 'More' }).click();
  await page.waitForFunction(() => !document.getAnimations().some((a) => a.effect?.target?.matches?.('dialog')));
  const box = await page.getByRole('dialog', { name: 'More' }).boundingBox();
  expect(box.width).toBe(390);
  expect(Math.round(box.y + box.height)).toBe(844);
});

test('desktop keeps the side bar with every section and no More tab', async ({ page }) => {
  await seed(page, workspace(10));
  await page.goto('/');
  const bar = page.getByRole('navigation');
  for (const name of ['Editor', 'Library', 'Statistics', 'For you', 'Discover', 'Seasonal', 'Play']) await expect(bar.getByRole('button', { name })).toBeVisible();
  await expect(bar.getByRole('button', { name: 'More' })).toBeHidden();
});
