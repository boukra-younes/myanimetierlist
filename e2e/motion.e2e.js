import { expect, nav, seed, test, workspace } from './helpers.js';

test('pages and charts animate in, and not at all when reduced motion is on', async ({ page }) => {
  await seed(page, workspace(40));
  await page.goto('/');
  await nav(page, 'Statistics');
  // Right after the page opens something is moving.
  const moving = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.target?.closest?.('main')).length);
  expect(moving).toBeGreaterThan(0);
  await expect(page.getByRole('heading', { name: 'Anime per tier' })).toBeVisible();
  await page.waitForTimeout(900);
  await page.screenshot({ path: process.env.SHOTS ? `${process.env.SHOTS}/motion-stats.png` : undefined });
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0); // everything has settled
});

test('nothing animates with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await seed(page, workspace(40));
  await page.goto('/');
  await nav(page, 'Statistics');
  await expect(page.getByRole('heading', { name: 'Anime per tier' })).toBeVisible();
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await nav(page, 'Editor');
  await expect(page.getByRole('heading', { name: /Unranked/ })).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/editor.png` });
});

test('the glow behind the page stays put while scrolling', async ({ page }) => {
  await seed(page, workspace(400));
  await page.goto('/');
  const glow = await page.evaluate(() => { const s = getComputedStyle(document.body, '::before'); return { position: s.position, pointer: s.pointerEvents, image: s.backgroundImage.includes('radial-gradient') }; });
  expect(glow).toEqual({ position: 'fixed', pointer: 'none', image: true });
  const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundAttachment);
  expect(bodyBg).not.toBe('fixed');
});
