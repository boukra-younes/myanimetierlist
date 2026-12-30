import { expect, media, nav, seed, test, workspace } from './helpers.js';

test('custom lists: make one from the details, add shows in bulk, filter by it, rename, delete, and they are kept', async ({ page }) => {
  await seed(page, workspace(12, { pooled: 0 }));
  await page.goto('/');
  await nav(page, 'Library');

  // From a show's details: a new list takes the show.
  await page.locator('.library .entry').getByRole('button', { name: /Show 1$/ }).first().click();
  const details = page.getByRole('article', { name: 'Show 1' });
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
  await page.getByRole('dialog', { name: 'Delete the list “Cozy”?' }).getByRole('button', { name: 'Delete list' }).click();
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
  const order = page.getByRole('article', { name: 'Show 1' }).getByRole('region', { name: 'Watch order' });
  await order.getByRole('button', { name: 'Show the watch order' }).click();
  const rows = order.getByRole('listitem');
  await expect(rows.first()).toContainText('Show 1');
  await expect(rows.first()).toContainText('(this show)');
  await expect(order).toContainText('Season Two');
  await expect(order.getByRole('listitem').filter({ hasText: 'Season Two' })).toContainText('Plan to Watch');
  await expect(order).toContainText('Optional: side stories');
  await expect(order.getByRole('listitem').filter({ hasText: 'Bonus OVA' })).toBeVisible();
});

test('save a poster: pick one, a size and a kind of file', async ({ page }) => {
  await seed(page, workspace(3, { pooled: 0 }));
  await page.route('**/api/anime?pictures=*', (r) => r.fulfill({ json: { pictures: ['https://cdn.myanimelist.net/images/anime/1/11l.jpg', 'https://cdn.myanimelist.net/images/anime/1/22l.jpg'] } }));
  const picture = (w, h) => page.evaluate(([a, b]) => { const c = document.createElement('canvas'); c.width = a; c.height = b; c.getContext('2d').fillRect(0, 0, a, b); return c.toDataURL('image/png').split(',')[1]; }, [w, h]);
  await page.goto('/');
  const [first, second] = [await picture(400, 600), await picture(300, 420)];
  await page.route('**/api/img?**', (r) => r.fulfill({ contentType: 'image/png', body: Buffer.from(r.request().url().includes('22l') ? second : first, 'base64') }));
  await nav(page, 'Library');
  await page.getByRole('button', { name: /Show 1\b/ }).first().click();
  await page.getByRole('article', { name: 'Show 1' }).getByRole('button', { name: 'Save poster' }).click();
  const dialog = page.getByRole('dialog', { name: 'Save poster' });
  await dialog.getByRole('group', { name: 'Choose a poster' }).getByRole('button').last().click();
  await expect(dialog.getByRole('radio', { name: /Original 300 × 420/ })).toBeChecked();
  const save = async () => {
    const [file] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Save poster' }).click()]);
    const chunks = []; for await (const c of await file.createReadStream()) chunks.push(c);
    return { name: file.suggestedFilename(), bytes: Buffer.concat(chunks) };
  };
  await dialog.getByLabel('Save as').selectOption('PNG');
  await dialog.getByRole('radio', { name: /Your own/ }).check();
  await dialog.getByLabel('Width').fill('50');
  await expect(dialog.getByRole('button', { name: 'Save poster' })).toBeDisabled();
  await dialog.getByLabel('Width').fill('600');
  await expect(dialog.getByRole('status')).toContainText('a little softer');
  const png = await save();
  expect(png.name).toBe('show-1-600px.png');
  expect([png.bytes.readUInt32BE(16), png.bytes.readUInt32BE(20)]).toEqual([600, 840]); // what is in the file itself
  await dialog.getByLabel('Save as').selectOption('JPG');
  await dialog.getByRole('radio', { name: /Small/ }).check();
  const jpg = await save();
  expect(jpg.name).toBe('show-1-225px.jpg');
  expect([...jpg.bytes.subarray(0, 2)]).toEqual([0xff, 0xd8]);
  await dialog.getByRole('button', { name: 'Close' }).last().click();
  await expect(page.getByRole('article', { name: 'Show 1' })).toBeVisible();
});

test('Unranked waits for a score before it shows what is on hold or dropped', async ({ page }) => {
  const ws = workspace(10, { pooled: 5 }); // 6 to 10 are unranked, 1 to 5 in tiers
  const { items } = Object.values(ws.lists)[0];
  for (const [id, status, score] of [['1', 'on_hold', 0], ['6', 'on_hold', 0], ['7', 'on_hold', 8], ['8', 'dropped', 0], ['9', 'watching', 0]]) Object.assign(items[id], { status, score });
  await seed(page, ws);
  await page.goto('/');
  const tray = page.getByRole('region', { name: 'Unranked' });
  await expect(tray.getByRole('heading', { name: 'Unranked (3)' })).toBeVisible();
  await expect(tray.locator('.card')).toHaveCount(3);
  await expect(tray.locator('.card[data-id="6"], .card[data-id="8"]')).toHaveCount(0);
  await expect(page.locator('.card[data-id="1"]')).toBeVisible(); // it has a tier
  await expect(page.getByText('10 anime · 5 ranked · 3 unranked')).toBeVisible();

  // Moving with the keyboard skips what is not there.
  await tray.locator('.card[data-id="7"]').focus();
  await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(() => tray.locator('.card').evaluateAll((all) => all.map((c) => c.dataset.id))).toEqual(['9', '7', '10']);

  // The Library still has them; with a score one joins Unranked.
  await tray.getByRole('button', { name: '1 on hold' }).click();
  await expect(page.getByText('1 of 10 anime match')).toBeVisible();
});
