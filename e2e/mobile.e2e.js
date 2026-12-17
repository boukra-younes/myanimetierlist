import { expect, nav, overflow, seed, test, workspace } from './helpers.js';

test('phone: five tabs, the rest behind More, and the title follows the section', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, workspace(10));
  await page.goto('/');
  const bar = page.getByRole('navigation');
  await expect(bar.getByRole('button', { name: 'More' })).toBeVisible(); // drawn, before reading the tabs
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

test.describe('phone tier list', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('a tap picks a show, a tier button places it, and Details stays one tap away', async ({ page }) => {
    await seed(page, workspace(40));
    await page.goto('/');
    await expect(page.locator('.touch-tip')).toBeVisible();
    const tray = page.getByRole('group', { name: 'Unranked', exact: true });
    await expect(tray.locator('.card')).toHaveCount(8);
    await tray.locator('.card').first().tap();
    const bar = page.getByRole('group', { name: 'Place the picked show' });
    await expect(bar).toBeVisible();
    await bar.getByRole('button', { name: 'B', exact: true }).tap();
    await expect(tray.locator('.card')).toHaveCount(7);
    await expect(page.getByRole('group', { name: 'Tier B', exact: true }).locator('.card')).toHaveCount(7);
    // Picking again and choosing Details opens the page for that show.
    await tray.locator('.card').first().tap();
    await bar.getByRole('button', { name: 'Details' }).tap();
    await expect(page.getByRole('dialog', { name: /Show 34/ })).toBeVisible();
  });

  test('four posters share a row and the unranked shows sit in a drawer above the tab bar', async ({ page }) => {
    await seed(page, workspace(40));
    await page.goto('/');
    const tops = await page.getByRole('group', { name: 'Tier S', exact: true }).locator('.card').evaluateAll((cs) => cs.map((c) => Math.round(c.getBoundingClientRect().top)));
    expect(tops.slice(0, 4).every((t) => t === tops[0])).toBe(true);
    const tray = await page.locator('.pool').boundingBox();
    const bar = await page.getByRole('navigation').boundingBox();
    expect(Math.round(tray.y + tray.height)).toBeLessThanOrEqual(Math.round(bar.y) + 1);
    expect(tray.width).toBe(390);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
});

test('desktop: unranked shows are centred on one line and run from the left once they wrap', async ({ page }) => {
  await seed(page, workspace(60, { pooled: 5 }));
  await page.goto('/');
  const zone = page.getByRole('group', { name: 'Unranked', exact: true });
  const gaps = () => zone.evaluate((z) => { const b = z.getBoundingClientRect(); const cs = [...z.querySelectorAll('.slot')].map((c) => c.getBoundingClientRect()); return { left: Math.round(cs[0].left - b.left), right: Math.round(b.right - cs[cs.length - 1].right) }; });
  const few = await gaps();
  expect(Math.abs(few.left - few.right)).toBeLessThanOrEqual(2);
  expect(few.left).toBeGreaterThan(40);
});

test('desktop: a long unranked list starts at the left edge', async ({ page }) => {
  await seed(page, workspace(60, { pooled: 40 }));
  await page.goto('/');
  const left = await page.getByRole('group', { name: 'Unranked', exact: true }).evaluate((z) => Math.round(z.querySelector('.slot').getBoundingClientRect().left - z.getBoundingClientRect().left));
  expect(left).toBeLessThan(15);
});
