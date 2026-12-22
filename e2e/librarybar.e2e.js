// In the Library the search bar floats under the top of the screen while the list scrolls, and settles back at the top.
import { test, expect, workspace, seed, nav } from './helpers.js';

for (const width of [1280, 390]) {
  test(`the Library search bar floats while scrolling (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await seed(page, workspace(60));
    await page.goto('/');
    await nav(page, 'Library');
    const search = page.getByRole('searchbox', { name: 'Search library' });
    const bar = page.locator('.lib-search');
    await expect(bar).not.toHaveClass(/stuck/);
    const start = (await search.boundingBox()).y;

    await page.mouse.wheel(0, 2000);
    await expect(bar).toHaveClass(/stuck/);
    const floating = (await search.boundingBox()).y;
    expect(floating).toBeLessThan(start);
    expect(floating).toBeGreaterThan(40); // under the menu, not behind it
    await expect(search).toBeInViewport();
    await search.fill('Show 42');
    await expect(page.getByRole('button', { name: 'Details of Show 42' })).toBeVisible();
    await search.fill('');

    // Filters open back up where they live; on a phone, in a sheet over the list.
    await page.mouse.wheel(0, 2000);
    await page.getByRole('button', { name: /^Filters/ }).click();
    await expect(page.locator('.filter-panel')).toBeInViewport();
    if (width < 861) await page.getByRole('dialog', { name: 'Sort and filter' }).getByRole('button', { name: /^Show \d+ anime/ }).click();

    await page.evaluate(() => scrollTo(0, 0));
    await expect(bar).not.toHaveClass(/stuck/);
    expect(Math.abs((await search.boundingBox()).y - start)).toBeLessThan(2);
  });
}
