import { expect, media, nav, overflow, seed, test, tier, workspace } from './helpers.js';

const view = (page, name) => expect(page.locator('main')).toHaveAttribute('data-view', name);

for (const [label, use] of [['wide screen', {}], ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]]) {
  test.describe(label, () => {
    test.use(use);

    test('pages have addresses: back, forward, reload and links all work', async ({ page }) => {
      await seed(page, workspace(30));
      await page.goto('/');
      await expect(page).toHaveTitle('Anime Tier List');
      await nav(page, 'Library');
      await expect(page).toHaveURL(/\/library$/);
      await expect(page).toHaveTitle('Library · Anime Tier List');
      await nav(page, 'Statistics');
      await expect(page).toHaveURL(/\/stats$/);
      await page.goBack();
      await view(page, 'library');
      await page.goBack();
      await view(page, 'editor');
      await expect(page).toHaveURL(/\/$/);
      await page.goForward();
      await view(page, 'library');
      await page.reload();
      await view(page, 'library');
      await page.goto('/seasonal');
      await view(page, 'seasonal');
    });

    test('back closes what is open first, then leaves the page', async ({ page }) => {
      await seed(page, workspace(30));
      await page.goto('/');
      await nav(page, 'Library');
      await page.getByRole('button', { name: 'Details of Show 1', exact: true }).first().click();
      const details = page.getByRole('article', { name: 'Show 1' });
      await expect(details).toBeVisible();
      await details.getByRole('button', { name: 'Remove from list' }).click();
      const ask = page.getByRole('dialog', { name: /Remove/ });
      await expect(ask).toBeVisible();
      await page.goBack();
      await expect(ask).toHaveCount(0);
      await expect(details).toBeVisible();
      await page.goBack();
      await expect(details).toHaveCount(0);
      await view(page, 'library');
      await page.goBack();
      await view(page, 'editor');
    });

    test('closing a dialog by its button leaves nothing behind in the history', async ({ page }) => {
      await seed(page, workspace(30));
      await page.goto('/');
      await nav(page, 'Library');
      for (const id of [1, 10]) {
        await page.getByRole('button', { name: `Details of Show ${id}`, exact: true }).first().click();
        await page.getByRole('button', { name: 'Back', exact: true }).click(); // on a phone it is in the top bar
        await expect(page.getByRole('article')).toHaveCount(0);
        await nav(page, 'Library'); // at once, while the step back is still on its way
      }
      await view(page, 'library');
      await page.goBack();
      await view(page, 'editor');
    });

    test('going back returns to the same place on the page; a new page starts at its top', async ({ page }) => {
      await seed(page, workspace(600));
      await page.goto('/library');
      await expect(page.getByRole('button', { name: 'Details of Show 1', exact: true })).toBeVisible();
      await page.evaluate(() => scrollTo(0, 2500));
      // The place is what is at the top of the screen: the list measures its rows, so the number itself may shift a little.
      const place = () => page.evaluate(() => {
        const el = [...document.querySelectorAll('.entry')].find((e) => e.getBoundingClientRect().bottom > 160);
        return el ? `${el.querySelector('button').ariaLabel} at ${Math.round(el.getBoundingClientRect().top / 10)}` : 'none';
      });
      await page.waitForTimeout(500);
      const before = await place();
      expect(before).toContain('Details of');
      await nav(page, 'Statistics');
      await view(page, 'stats');
      expect(await page.evaluate(() => scrollY)).toBe(0);
      await page.goBack();
      await view(page, 'library');
      await expect.poll(place).toBe(before);
      await page.waitForTimeout(700);
      expect(await place()).toBe(before);
      await page.reload();
      await expect.poll(place).toBe(before);
      await nav(page, 'Library'); // the open page's own tab goes to the top
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  });
}

test('filters chosen in Statistics come back with the back button', async ({ page }) => {
  await seed(page, workspace(40));
  await page.goto('/stats');
  await page.getByTitle('Show S in the Library').first().click();
  await view(page, 'library');
  const count = page.getByText(/ match/).first();
  const text = await count.textContent();
  await nav(page, 'Editor');
  await expect(tier(page, 'S')).toBeVisible();
  await page.goBack();
  await view(page, 'library');
  await expect(count).toHaveText(text);
  await nav(page, 'Library'); // the tab itself shows everything
  await expect(count).not.toHaveText(text);
});

test('filters from Statistics that were cleared stay cleared after a reload', async ({ page }) => {
  await seed(page, workspace(40));
  await page.goto('/stats');
  await page.getByTitle('Show S in the Library').first().click();
  await view(page, 'library');
  const count = page.getByText(/ match/).first();
  await page.getByRole('button', { name: 'Clear all filters' }).click();
  await expect(page).toHaveURL(/\/library$/);
  const everything = await count.textContent();
  await page.reload();
  await view(page, 'library');
  await expect(count).toHaveText(everything);
});

test('addresses from before still work, and one that names nothing shows the tier list', async ({ page }) => {
  await seed(page, workspace(6));
  await page.goto('/#library');
  await view(page, 'library');
  await expect(page).toHaveURL(/\/library$/);
  await page.goto('/#stats');
  await view(page, 'stats');
  await expect(page).toHaveURL(/\/stats$/);
  await page.goto('/nothing/here');
  await view(page, 'editor');
  await expect(page).toHaveURL(/4173\/$/);
});

test('the sections are links, so they open in a new tab too', async ({ page, context }) => {
  await seed(page, workspace(6));
  await page.goto('/');
  const library = page.getByRole('navigation').getByRole('link', { name: 'Library' });
  await expect(library).toHaveAttribute('href', '/library');
  const opened = context.waitForEvent('page');
  await library.click({ modifiers: ['ControlOrMeta'] });
  await expect(await opened).toHaveURL(/\/library$/);
  await view(page, 'editor'); // this tab stays where it was
});

test('a show has its own address: it opens from a link, and going back finds the page as it was left', async ({ page }) => {
  await seed(page, workspace(300));
  await page.goto('/library');
  await page.getByRole('searchbox').fill('Show 2');
  const count = page.getByText(/ match/).first();
  await expect(count).toContainText('111 of 300');
  const matches = await count.textContent();
  await page.evaluate(() => scrollTo(0, 900));
  const target = page.locator('.entry button[aria-label^="Details of"]').filter({ visible: true }).nth(12);
  const name = (await target.getAttribute('aria-label')).replace('Details of ', '');
  await target.click();
  await expect(page).toHaveURL(/\/anime\/\d+$/);
  await expect(page).toHaveTitle(`${name} · Anime Tier List`);
  const show = page.getByRole('article', { name, exact: true });
  await expect(show).toBeFocused(); // the keyboard is on the new page
  expect(await page.evaluate(() => scrollY)).toBe(0);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.reload();
  await expect(show).toBeVisible(); // opened from its address, with nothing underneath
  await page.goBack();
  await view(page, 'library');
  await expect(show).toHaveCount(0);

  await page.getByRole('searchbox').fill('Show 2');
  await page.evaluate(() => scrollTo(0, 900));
  const before = await page.evaluate(() => scrollY);
  await page.locator('.entry button[aria-label^="Details of"]').filter({ visible: true }).nth(12).click();
  await expect(page.getByRole('article')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await view(page, 'library');
  await expect(page.getByRole('searchbox')).toHaveValue('Show 2'); // the search was not lost
  await expect(count).toHaveText(matches);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(before);
});

test('a show opened from its address can be left for the tier list, and unknown ids are harmless', async ({ page }) => {
  await seed(page, workspace(6));
  await page.goto('/anime/3');
  await expect(page.getByRole('article', { name: 'Show 3' })).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await view(page, 'editor');
  await expect(page).toHaveURL(/4173\/$/);
  await page.goto('/anime');
  await view(page, 'editor');
  await page.goto('/series/999');
  await expect(page.getByRole('article', { name: 'Series' })).toContainText('This show is not on your list.');
});

test('a related show opened from a show\'s page is called by its name while it loads', async ({ page }) => {
  await seed(page, workspace(3));
  await page.route('https://graphql.anilist.co/**', (r) => {
    if (r.request().postData().includes('externalLinks') && r.request().postData().includes('"id":3')) return r.fulfill({ json: { data: { Media: media(3, { relations: { edges: [{ relationType: 'SEQUEL', node: { idMal: 77, type: 'ANIME', format: 'TV', title: { romaji: 'The Next One' } } }] } }) } } });
    return r.fulfill({ status: 500, body: '' });
  });
  await page.goto('/anime/3');
  await page.getByRole('article', { name: 'Show 3' }).getByRole('button', { name: /The Next One/ }).click();
  await expect(page).toHaveURL(/\/anime\/77$/);
  await expect(page.getByRole('article', { name: 'The Next One' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('article', { name: 'Show 3' })).toBeVisible();
});

test('settings and share are pages: their own addresses, and back to where you were', async ({ page }) => {
  await seed(page, workspace(12));
  await page.goto('/library');
  await page.getByRole('searchbox').fill('Show 1');
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('menuitem', { name: 'Settings' }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page).toHaveTitle('Settings · Anime Tier List');
  await expect(page.getByRole('article', { name: 'Settings' })).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await view(page, 'library');
  await expect(page.getByRole('searchbox')).toHaveValue('Show 1');

  await page.goto('/');
  await page.getByRole('button', { name: 'Share link' }).click();
  await expect(page).toHaveURL(/\/share\/link$/);
  const share = page.getByRole('article', { name: 'Share' });
  await share.getByRole('button', { name: 'Image' }).click();
  await expect(page).toHaveURL(/\/share$/);
  await expect(share.getByRole('button', { name: 'Save image' })).toBeEnabled({ timeout: 15_000 });
  await page.goBack(); // one step, however many times the tab changed
  await view(page, 'editor');
});

test('tabs have addresses: links open them, reload keeps them, and back leaves the page in one step', async ({ page }) => {
  await seed(page, workspace(12));
  await page.goto('/stats/genres');
  await expect(page.getByRole('group', { name: 'Section' }).getByRole('button', { name: 'Genres' })).toHaveAttribute('aria-pressed', 'true');
  await nav(page, 'Seasonal');
  await page.getByRole('button', { name: /^Watch later \(/ }).click();
  await expect(page).toHaveURL(/\/seasonal\/watch$/);
  await page.reload();
  await expect(page.getByText('Nothing saved for later yet.')).toBeVisible();
  await page.goBack();
  await view(page, 'stats');
  await expect(page).toHaveURL(/\/stats\/genres$/);

  await nav(page, 'Discover');
  await page.getByRole('group', { name: 'Discover by' }).getByRole('button', { name: 'Rankings' }).click();
  await expect(page).toHaveURL(/\/discover\/rankings$/);
  await nav(page, 'Editor');
  await nav(page, 'Discover'); // the way that was being used
  await expect(page).toHaveURL(/\/discover\/rankings$/);

  await nav(page, 'Play');
  await page.getByRole('button', { name: /^Blind ranking/ }).click();
  await expect(page).toHaveURL(/\/play\/blind$/);
  await page.goBack(); // a game is a step from the list of games
  await expect(page.getByRole('heading', { name: 'Play', exact: true })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('heading', { name: 'Blind ranking' })).toBeVisible();
  await nav(page, 'Editor');
  await nav(page, 'Play'); // and coming back to Play goes back into it
  await expect(page.getByRole('heading', { name: 'Blind ranking' })).toBeVisible();
  await page.getByRole('button', { name: 'All games' }).click();
  await expect(page).toHaveURL(/\/play$/);
});

test('the library keeps its search and filters, and says them in its address', async ({ page }) => {
  await seed(page, workspace(60));
  await page.goto('/library');
  const search = page.getByRole('searchbox');
  const count = page.getByText(/ match/).first();
  await search.fill('Show 1');
  await page.getByRole('button', { name: /^Completed/ }).first().click();
  await expect(page).toHaveURL(/\/library\?q=Show\+1&status=completed$/);
  const matches = await count.textContent();

  await nav(page, 'Editor'); // away and back: as it was left
  await nav(page, 'Library');
  await expect(search).toHaveValue('Show 1');
  await expect(count).toHaveText(matches);
  await expect(page).toHaveURL(/\/library\?q=Show\+1&status=completed$/);

  await page.reload(); // and from the address alone
  await expect(search).toHaveValue('Show 1');
  await expect(count).toHaveText(matches);

  await page.goto('/library?q=Show+2');
  await expect(search).toHaveValue('Show 2');
  await page.getByRole('searchbox').fill('');
  await expect(page).toHaveURL(/\/library$/);
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('the way back from a show is in the top bar, and stays in reach', async ({ page }) => {
    await seed(page, workspace(8));
    await page.goto('/library');
    await page.getByRole('button', { name: 'Details of Show 3' }).first().tap();
    await expect(page.getByRole('article', { name: 'Show 3' })).toBeVisible();
    const back = page.getByRole('banner').getByRole('button', { name: 'Back' });
    await expect(page.getByRole('button', { name: 'Back', exact: true })).toHaveCount(1); // not twice
    await page.mouse.wheel(0, 600);
    await expect(back).toBeInViewport();
    await back.tap();
    await view(page, 'library');
    await expect(page.getByRole('banner').getByRole('button', { name: 'Back' })).toHaveCount(0);
  });
});
