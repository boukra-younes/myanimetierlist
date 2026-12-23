import { expect, media, nav, seed, test, workspace } from './helpers.js';

test('custom lists: make one from the details, add shows in bulk, filter by it, rename, delete, and they are kept', async ({ page }) => {
  await seed(page, workspace(12, { pooled: 0 }));
  await page.goto('/');
  await nav(page, 'Library');

  // From a show's details: a new list takes the show.
  await page.locator('.library .entry').getByRole('button', { name: /Show 1$/ }).first().click();
  const details = page.getByRole('dialog', { name: 'Show 1' });
  await details.getByLabel('New list name').fill('Comfort anime');
  await details.getByRole('button', { name: 'Create' }).click();
  await expect(details.getByRole('button', { name: 'Comfort anime' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');

  // In bulk from the Library.
  await page.getByLabel('Select Show 2').check();
  await page.getByLabel('Select Show 3').check();
  await page.getByRole('button', { name: 'Add to list' }).click();
  await page.getByRole('dialog', { name: 'Add 2 to a list' }).getByRole('button', { name: /Comfort anime/ }).click();
  await expect(page.getByText('Added 2 to “Comfort anime”')).toBeVisible();

  // Filter by the list.
  await page.getByRole('button', { name: /^Filters/ }).click();
  await page.getByLabel('List', { exact: true }).selectOption({ label: 'Comfort anime (3)' });
  await expect(page.getByText('3 of 12 anime match')).toBeVisible();

  // Kept after a reload, then renamed and deleted.
  await page.reload();
  await nav(page, 'Library');
  await page.getByRole('button', { name: /^Filters/ }).click();
  await page.getByRole('button', { name: 'Manage lists' }).click();
  const manage = page.getByRole('dialog', { name: 'Your lists' });
  await expect(manage).toContainText('Comfort anime');
  await manage.getByRole('button', { name: 'Rename Comfort anime' }).click();
  await manage.getByLabel('New name for Comfort anime').fill('Cozy');
  await manage.getByRole('button', { name: 'Save' }).click();
  await expect(manage).toContainText('Cozy');
  await manage.getByRole('button', { name: 'Delete Cozy' }).click();
  await expect(manage).toContainText('No lists yet');
});

test('watch order: a franchise in story order, with where each part stands on the list', async ({ page }) => {
  const ws = workspace(12, { pooled: 0 });
  ws.watchlist = { 9002: { id: '9002', title: 'Season Two', at: 1, en: true } };
  await seed(page, ws);
  const named = (id, title, year, format = 'TV') => media(id, { title: { romaji: title }, seasonYear: year, format, relations: { edges: [] } });
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { query, variables } = r.request().postDataJSON();
    if (query.includes('Media(idMal')) return r.fulfill({ json: { data: { Media: { ...named(variables.id, variables.id === 1 ? 'Show 1' : 'Other', 2020), relations: { edges: [] } } } } });
    const edge = (type, node) => ({ relationType: type, node });
    const found = (variables.ids ?? []).map((id) => {
      if (id === 1) return { ...named(1, 'Show 1', 2020), relations: { edges: [edge('SEQUEL', named(9002, 'Season Two', 2022)), edge('SEQUEL', named(9003, 'The Movie', 2023, 'MOVIE')), edge('SIDE_STORY', named(9004, 'Bonus OVA', 2021, 'OVA'))] } };
      if (id === 9002) return { ...named(9002, 'Season Two', 2022), relations: { edges: [edge('PREQUEL', named(1, 'Show 1', 2020))] } };
      return null;
    }).filter(Boolean);
    return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: found } } } });
  });
  await page.goto('/');
  await nav(page, 'Library');
  await page.locator('.library .entry').getByRole('button', { name: /Show 1$/ }).first().click();
  const order = page.getByRole('dialog', { name: 'Show 1' }).getByRole('region', { name: 'Watch order' });
  await order.getByRole('button', { name: 'Show the watch order' }).click();
  const rows = order.getByRole('listitem');
  await expect(rows.first()).toContainText('Show 1');
  await expect(rows.first()).toContainText('(this show)');
  await expect(order).toContainText('Season Two');
  await expect(order.getByRole('listitem').filter({ hasText: 'Season Two' })).toContainText('Plan to Watch');
  await expect(order).toContainText('Optional: side stories');
  await expect(order.getByRole('listitem').filter({ hasText: 'Bonus OVA' })).toBeVisible();
});
