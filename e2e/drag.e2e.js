import { expect, pool, seed, test, tier, workspace } from './helpers.js';

const ids = (zone) => zone.locator('.slot').evaluateAll((els) => els.map((e) => e.dataset.id));
const middle = async (loc) => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, ...b, left: b.x }; };
const card = (page, id) => page.locator(`.slot[data-id="${id}"]`);

// 12 ranked over 5 tiers (S: 5, 10 · A: 1, 6, 11 · B: 2, 7, 12 · C: 3, 8 · D: 4, 9) and 6 unranked (13–18).
const start = async (page, count = 18, pooled = 6) => { await seed(page, workspace(count, { pooled })); await page.goto('/'); await expect(card(page, 1)).toBeVisible(); };
const hold = async (page, id) => { const from = await middle(card(page, id)); await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(from.x + 12, from.y, { steps: 3 }); };
const over = async (page, id, side) => { const to = await middle(card(page, id)); await page.mouse.move(to.x + (side === 'left' ? -14 : 14), to.y, { steps: 6 }); };

test('drag: a drop on the left or right half of a card goes before or after it', async ({ page }) => {
  await start(page);
  const before = await ids(tier(page, 'A'));
  const target = before[1];
  await hold(page, 13);
  await over(page, target, 'left');
  await expect(page.locator('.slot[class*="before:bg-accent"]')).toHaveCount(1); // the line shows where it lands
  await page.mouse.up();
  await expect.poll(() => ids(tier(page, 'A'))).toEqual([before[0], '13', ...before.slice(1)]);
  await hold(page, 14);
  await over(page, target, 'right');
  await page.mouse.up();
  await expect.poll(() => ids(tier(page, 'A'))).toEqual([before[0], '13', target, '14', ...before.slice(2)]);
  // Within one row, and back to where it was.
  await hold(page, 13);
  await over(page, before[0], 'left');
  await page.mouse.up();
  await expect.poll(() => ids(tier(page, 'A'))).toEqual(['13', before[0], target, '14', ...before.slice(2)]);
  await page.waitForTimeout(100); // dnd-kit swallows a click in the 50 ms after a drop
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => ids(tier(page, 'A'))).toEqual([before[0], '13', target, '14', ...before.slice(2)]);
});

test('drag: free space puts it last, Escape puts it back, a locked tier takes nothing', async ({ page }) => {
  await start(page);
  const s = await ids(tier(page, 'S'));
  const box = await tier(page, 'S').boundingBox();
  await hold(page, 13);
  await page.mouse.move(box.x + box.width - 30, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => ids(tier(page, 'S'))).toEqual([...s, '13']);

  await hold(page, 14);
  await page.mouse.move(box.x + box.width - 30, box.y + box.height / 2, { steps: 6 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await page.waitForTimeout(150);
  expect(await ids(tier(page, 'S'))).toEqual([...s, '13']);
  expect(await ids(pool(page))).toContain('14');
  await expect(page.locator('.slot.opacity-40')).toHaveCount(0);

  await page.getByLabel('Options for tier A').click();
  await page.getByRole('button', { name: 'Lock', exact: true }).first().click();
  const a = await ids(tier(page, 'A'));
  const target = await tier(page, 'A').boundingBox();
  await hold(page, 14);
  await page.mouse.move(target.x + target.width - 30, target.y + target.height / 2, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(150);
  expect(await ids(tier(page, 'A'))).toEqual(a);
});

test('drag: lands under the pointer on a scrolled page, also after the page scrolls by itself', async ({ page }) => {
  await start(page, 260, 20);
  await page.evaluate(() => scrollTo(0, 500));
  const seen = await page.evaluate(() => [...document.querySelectorAll('.board .slot')].find((el) => { const b = el.getBoundingClientRect(); return b.top > 120 && b.bottom < innerHeight - 260; }).dataset.id);
  const from = await pool(page).locator('.slot').first().getAttribute('data-id');
  await hold(page, from);
  await over(page, seen, 'left');
  await page.mouse.up();
  await expect.poll(() => page.evaluate((id) => document.querySelector(`.board .slot[data-id="${id}"]`)?.previousElementSibling?.dataset.id, seen)).toBe(from);

  // Held near the top edge, the page scrolls; the drop still goes where the pointer is.
  const next = await pool(page).locator('.slot').first().getAttribute('data-id');
  await page.evaluate(() => scrollTo(0, 500));
  await hold(page, next);
  await page.mouse.move(500, 30, { steps: 8 });
  await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(420);
  await page.mouse.move(500, 300, { steps: 6 });
  await page.waitForTimeout(400);
  const under = await page.evaluate(() => document.elementsFromPoint(500, 300).find((e) => e.matches('.slot'))?.dataset.id);
  await page.mouse.up();
  if (under) await expect.poll(() => page.evaluate((id) => { const el = document.querySelector(`.board .slot[data-id="${id}"]`); return [el.previousElementSibling?.dataset.id, el.nextElementSibling?.dataset.id]; }, under)).toContain(next);
  expect(await ids(pool(page))).not.toContain(next);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('drag: holding a card with a finger picks it up, a swipe does not', async ({ page }) => {
    await start(page);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const s = await ids(tier(page, 'S'));
    const from = await middle(tier(page, 'C').locator('.slot').first());
    const id = await tier(page, 'C').locator('.slot').first().getAttribute('data-id');
    const to = await tier(page, 'S').boundingBox();
    await touch('touchStart', from.x, from.y);
    await page.waitForTimeout(400);
    for (let i = 1; i <= 8; i++) await touch('touchMove', from.x + ((to.x + to.width - 20 - from.x) * i) / 8, from.y + ((to.y + to.height / 2 - from.y) * i) / 8);
    await touch('touchEnd');
    await expect.poll(() => ids(tier(page, 'S'))).toEqual([...s, id]);

    const all = await ids(tier(page, 'A'));
    const again = await middle(tier(page, 'A').locator('.slot').first());
    await touch('touchStart', again.x, again.y);
    for (let i = 1; i <= 6; i++) await touch('touchMove', again.x, again.y - i * 25);
    await touch('touchEnd');
    await page.waitForTimeout(200);
    expect(await ids(tier(page, 'A'))).toEqual(all);
  });
});
