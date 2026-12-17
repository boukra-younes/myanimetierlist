// Shows still airing carry a small green badge in the top left corner of their cover, wherever a cover is drawn.
import { test, expect, workspace, seed, nav, media } from './helpers.js';

const card = (id) => ({ id, title: `Show ${id}`, genres: ['Action'], year: 2010, format: 'TV', studio: 'Studio', episodes: 24, duration: 24, airing: Number(id) % 2 ? 'RELEASING' : 'FINISHED' });

// Every badge sits in the top left of the cover beside it, never outside it.
const inCorner = (page) => page.evaluate(() => [...document.querySelectorAll('.ongoing')].filter((b) => b.offsetParent).map((b) => {
  const cover = b.parentElement.querySelector(':scope > img, :scope > .nocover').getBoundingClientRect();
  const r = b.getBoundingClientRect();
  return r.left >= cover.left && r.top >= cover.top && r.left - cover.left < Math.min(50, cover.width / 2) && r.top - cover.top < Math.min(50, cover.height / 3);
}));

test.beforeEach(async ({ page }) => {
  await page.route('**/api/anime?cards=**', (r) => r.fulfill({ json: { c: Object.fromEntries(new URL(r.request().url()).searchParams.get('cards').split(',').map((id) => [id, card(id)])), missing: [] } }));
});

test('ongoing shows have a green badge on the board and in the library', async ({ page }) => {
  await seed(page, workspace(6));
  await page.goto('/');
  const airing = page.locator('.card[data-id="1"]');
  await expect(airing.locator('.ongoing')).toBeVisible({ timeout: 10000 });
  await expect(page.locator('.card[data-id="2"] .ongoing')).toHaveCount(0);
  await expect(airing).toHaveAttribute('aria-label', /ongoing/);
  await expect(airing.locator('.ongoing')).toHaveAttribute('aria-label', 'Ongoing');
  // Pointing at it spells it out.
  await expect(airing.locator('.ongoing-text')).toHaveCSS('opacity', '0');
  await airing.locator('.ongoing').hover();
  await expect(airing.locator('.ongoing-text')).toHaveCSS('opacity', '1');
  await expect(airing.locator('.ongoing')).toContainText('Ongoing');
  expect((await inCorner(page)).every(Boolean)).toBe(true);

  await nav(page, 'Library');
  const entry = page.getByRole('button', { name: 'Details of Show 3' });
  await expect(entry.locator('.ongoing')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Details of Show 4' }).locator('.ongoing')).toHaveCount(0);
  const flags = await inCorner(page);
  expect(flags.length).toBeGreaterThan(0);
  expect(flags.every(Boolean)).toBe(true);
});

test('shows from AniList say themselves whether they air', async ({ page }) => {
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { query } = r.request().postDataJSON();
    if (query.includes('Media(idMal')) return r.fallback();
    const shows = [1, 2, 3].map((n) => media(500 + n, { title: { romaji: `Season show ${n}` }, status: n === 1 ? 'RELEASING' : 'FINISHED' }));
    return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: query.includes('idMal_in') ? [] : shows } } } });
  });
  await seed(page, workspace(2));
  await page.goto('/');
  await nav(page, 'Seasonal');
  await expect(page.getByRole('button', { name: 'Details of Season show 1' }).first().locator('.ongoing')).toBeVisible({ timeout: 10000 });
  await expect(page.getByRole('button', { name: 'Details of Season show 2' }).first().locator('.ongoing')).toHaveCount(0);
  expect((await inCorner(page)).every(Boolean)).toBe(true);
});
