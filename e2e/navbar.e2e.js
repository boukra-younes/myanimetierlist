// The menu: its highlight sits on the open section, and everything fits from the narrowest window of each layout.
import { test, expect, workspace, seed, nav, overflow } from './helpers.js';

for (const width of [320, 390, 861, 1181, 1600]) {
  test(`the menu fits and marks the open section (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await seed(page, workspace(12));
    await page.goto('/');
    const bar = page.getByRole('navigation', { name: 'Sections' });
    const off = () => bar.evaluate((el) => {
      const on = [...el.querySelectorAll('[aria-current="page"]')].filter((b) => b.offsetWidth);
      if (on.length !== 1) return 999;
      const middle = (n) => { const b = n.getBoundingClientRect(); return b.left + b.width / 2; };
      return Math.abs(middle(on[0]) - middle(on[0].parentElement.querySelector(':scope > span[aria-hidden]')));
    });
    for (const name of ['Library', 'Seasonal', 'Discover']) {
      await nav(page, name);
      await expect.poll(off).toBeLessThan(1.5); // once it has slid there
    }
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    const outside = await bar.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return [...el.querySelectorAll('a, button, img')].filter((b) => b.offsetWidth).filter((b) => { const r = b.getBoundingClientRect(); return r.left < box.left || r.right > box.right + 0.5 || r.bottom > box.bottom; }).length;
    });
    expect(outside).toBe(0);
  });
}
