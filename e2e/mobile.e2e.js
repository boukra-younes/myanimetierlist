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
  await page.waitForFunction(() => !document.getAnimations().some((a) => a.effect?.target?.matches?.('.dlg')));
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

test.describe('phone layouts', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('tier list: the board starts high on the screen and the other tools are one tap away', async ({ page }) => {
    const ws = workspace(40);
    Object.values(ws.lists)[0].items['1'].status = 'watching';
    await seed(page, ws);
    await page.goto('/');
    await expect(page.getByRole('region', { name: 'Currently watching' })).toBeVisible();
    expect((await page.getByRole('group', { name: 'Tier S', exact: true }).boundingBox()).y).toBeLessThan(330);
    await page.getByRole('button', { name: 'Tools' }).tap();
    const sheet = page.getByRole('dialog', { name: 'Tier list tools' });
    for (const name of ['Save image', 'Share link', 'Full screen', 'Settings', 'One per series']) await expect(sheet.getByRole('button', { name })).toBeVisible();
    await sheet.getByRole('button', { name: 'Share link' }).tap();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('library: posters start high, and sorting, filters and actions share one sheet', async ({ page }) => {
    await seed(page, workspace(40));
    await page.goto('/');
    await nav(page, 'Library');
    expect((await page.getByRole('button', { name: 'Details of Show 1', exact: true }).boundingBox()).y).toBeLessThan(270);
    await page.getByRole('button', { name: /^Filters/ }).tap();
    const sheet = page.getByRole('dialog', { name: 'Sort and filter' });
    await sheet.getByLabel('Score', { exact: true }).selectOption('10');
    await sheet.getByLabel('Sort', { exact: true }).selectOption({ index: 1 });
    await sheet.getByRole('button', { name: 'Show 3 anime' }).tap();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole('button', { name: 'Filters (1)' })).toBeVisible();
    await page.getByRole('button', { name: /^Filters/ }).tap();
    await sheet.getByRole('button', { name: 'Select all' }).tap();
    await expect(sheet).toBeHidden();
    await expect(page.getByText('3 selected')).toBeVisible();
  });

  test('discover: the swipe card and its buttons fit above the tab bar, and the options are in a sheet', async ({ page }) => {
    await seed(page, workspace(12));
    await page.goto('/');
    await nav(page, 'Discover');
    await page.getByRole('group', { name: 'Deck' }).getByRole('button', { name: 'This season' }).tap();
    await expect(page.locator('article.sw-card.front')).toBeVisible();
    const bar = await page.getByRole('navigation').boundingBox();
    for (const name of ['Skip', 'Seen it', 'Watch later']) {
      const box = await page.getByRole('button', { name, exact: true }).boundingBox();
      expect(box.y + box.height, name).toBeLessThanOrEqual(bar.y);
    }
    await page.getByRole('button', { name: 'Skip', exact: true }).tap();
    await page.getByRole('button', { name: 'Filters', exact: true }).tap();
    await page.getByRole('dialog', { name: 'Swipe options' }).getByRole('button', { name: 'See skipped shows (1)' }).tap();
    await expect(page.getByRole('button', { name: 'Bring back' })).toBeVisible();
    await page.getByRole('button', { name: 'Genre & year' }).tap();
    await page.getByRole('button', { name: /^Filters/ }).tap();
    const sheet = page.getByRole('dialog', { name: 'Sort and filter' });
    await sheet.getByLabel('Type').selectOption('MOVIE');
    await sheet.getByRole('button', { name: 'Show 0 shows' }).tap();
    await expect(page.getByText('Nothing matches these filters.')).toBeVisible();
  });

  test('seasonal, statistics and profile: the content starts on the first screen, with one line of tabs', async ({ page }) => {
    await seed(page, workspace(40));
    await page.goto('/');
    await nav(page, 'Seasonal');
    await expect(page.locator('.rec-grid > li').first()).toBeVisible();
    expect((await page.locator('.rec-grid > li').first().boundingBox()).y).toBeLessThan(380);
    await page.getByRole('button', { name: 'Previous season' }).tap();
    await page.getByRole('button', { name: 'Back to the current season' }).tap();
    await expect(page.getByText('On now')).toBeVisible();
    await page.getByRole('button', { name: /^Filters/ }).tap();
    await page.getByRole('dialog', { name: 'Sort and filter' }).getByRole('button', { name: /^Show \d+ shows/ }).tap();
    await nav(page, 'Statistics');
    const tabs = page.getByRole('group', { name: 'Section' });
    expect((await tabs.boundingBox()).height).toBeLessThan(60);
    await tabs.getByRole('button', { name: 'Taste' }).tap();
    await expect(tabs.getByRole('button', { name: 'Taste' })).toBeInViewport({ ratio: 1 });
    await page.getByLabel('Which shows').selectOption({ label: 'Shows: Completed' });
    await nav(page, 'Profile');
    const jump = page.getByRole('group', { name: 'Jump to a section' });
    await jump.getByRole('button', { name: 'Goals' }).tap();
    await expect(jump.getByRole('button', { name: 'Goals' })).toHaveAttribute('aria-current', 'true');
    await expect(jump).toBeInViewport(); // it stays under the top bar
    const heading = await page.locator('#p-goals h2').boundingBox();
    const line = await jump.boundingBox();
    expect(heading.y).toBeGreaterThanOrEqual(line.y + line.height);
  });

  test('settings: the title and the section names stay in place, and a section is one tap away', async ({ page }) => {
    await seed(page, workspace(20));
    await page.goto('/');
    await nav(page, 'Settings');
    const settings = page.getByRole('dialog', { name: 'Settings' });
    const jump = settings.getByRole('group', { name: 'Jump to a setting' });
    await jump.getByRole('button', { name: 'Arrange' }).tap();
    await expect(settings.getByRole('button', { name: 'Clear list' })).toBeInViewport();
    await expect(settings.getByRole('button', { name: 'Close' })).toBeInViewport();
    await expect(jump).toBeInViewport();
  });
});
