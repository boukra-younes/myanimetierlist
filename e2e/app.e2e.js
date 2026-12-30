import { gunzipSync } from 'node:zlib';
import { expect, media, nav, overflow, pool, seed, test, tier, workspace } from './helpers.js';

test('drag, tap, undo and persistence', async ({ page }) => {
  await seed(page, workspace(5, { pooled: 5 }));
  await page.goto('/');
  await pool(page).locator('.card').first().dragTo(tier(page, 'S'), { steps: 10 });
  await expect(tier(page, 'S').locator('.card')).toHaveCount(1);
  await tier(page, 'S').locator('.card').focus();
  await page.keyboard.press('s');
  await tier(page, 'B').click();
  await expect(tier(page, 'B').locator('.card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(tier(page, 'S').locator('.card')).toHaveCount(1);
  await page.reload();
  await expect(tier(page, 'S').locator('.card')).toHaveCount(1);
});

test('keyboard moves, shortcuts dialog and focus return', async ({ page }) => {
  await seed(page, workspace(3, { pooled: 3 }));
  await page.goto('/');
  await pool(page).locator('.card').first().focus();
  await page.keyboard.press('2');
  await expect(tier(page, 'A').locator('.card')).toBeFocused();
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog')).toContainText('Undo');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(tier(page, 'A').locator('.card')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('article', { name: 'Show 1' })).toBeVisible();
  await page.keyboard.press('Escape'); // back to the board, and to the card
  await expect(tier(page, 'A').locator('.card')).toBeFocused();
});

test('3000 shows load and move quickly', async ({ page }) => {
  await seed(page, workspace(3000, { pooled: 600 }));
  let start = Date.now();
  await page.goto('/');
  await expect(page.getByText('3000 anime')).toBeVisible();
  const load = Date.now() - start;
  await pool(page).locator('.card').first().focus();
  start = Date.now();
  await page.keyboard.press('1');
  await expect(page.getByRole('heading', { name: 'Unranked (599)' })).toBeVisible();
  const move = Date.now() - start;
  test.info().annotations.push({ type: 'timing', description: `load ${load} ms, move ${move} ms` });
  console.log(`3000 shows: load ${load} ms, move ${move} ms`);
  expect(load).toBeLessThan(8000);
  expect(move).toBeLessThan(3000);
});

for (const [count, width] of [[400, 1280], [5000, 1280], [400, 390], [5000, 390]]) {
  test(`statistics with ${count} shows at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await seed(page, workspace(count));
    await page.goto('/');
    await nav(page, 'Statistics');
    await expect(page.getByRole('heading', { name: 'Anime per tier' })).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.getByTitle('Show S in the Library').first().click();
    await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible();
  });
}

test('no section overflows at common widths', async ({ page }) => {
  await seed(page, workspace(40));
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    for (const name of ['Editor', 'Library', 'Statistics', 'For you', 'Seasonal', 'Play']) {
      await nav(page, name);
      await expect(page.locator('main')).not.toContainText('Loading…');
      expect(await overflow(page), `${name} at ${width}px`).toBeLessThanOrEqual(0);
    }
  }
});

test('seasonal navigation', async ({ page }) => {
  await page.goto('/');
  await nav(page, 'Seasonal');
  const season = await page.getByLabel('Season', { exact: true }).inputValue();
  const year = await page.getByLabel('Year', { exact: true }).inputValue();
  await expect(page.getByRole('heading', { name: `${season} ${year} #1` })).toBeVisible();
  await page.getByRole('button', { name: 'Previous', exact: true }).click();
  await expect(page.getByRole('heading', { name: `${season} ${year} #1` })).toHaveCount(0);
  await page.getByRole('button', { name: 'Current season' }).click();
  await expect(page.getByRole('heading', { name: `${season} ${year} #1` })).toBeVisible();
});

test('tournament: stop, resume after reload, review and apply', async ({ page }) => {
  await seed(page, workspace(6, { pooled: 6 }));
  await page.goto('/');
  await nav(page, 'Play');
  await page.getByRole('button', { name: /^Tournament/ }).click();
  await page.getByRole('radio', { name: /Ranking duels/ }).check();
  await page.getByRole('radio', { name: /Every show on its own/ }).check();
  await page.getByRole('button', { name: 'Start' }).click();
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft');
  await page.getByRole('button', { name: 'Stop' }).click();
  await page.reload(); // the game has its own address, so it is still open
  await expect(page).toHaveURL(/\/play\/tournament$/);
  await expect(page.getByText(/4 of about/)).toBeVisible();
  await page.getByRole('button', { name: 'Resume' }).click();
  await page.keyboard.press('ArrowRight');
  await page.getByRole('button', { name: 'Review results' }).first().click();
  await page.getByRole('button', { name: 'Apply to my board' }).click();
  await nav(page, 'Editor');
  await expect(pool(page).locator('.card')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(pool(page).locator('.card')).toHaveCount(6);
});

test('swipe: drag, undo and skipped', async ({ page }) => {
  await page.goto('/');
  await nav(page, 'Discover');
  const card = page.locator('article.sw-card.front');
  const title = card.getByRole('heading');
  const drag = async (by) => {
    const box = await card.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + 120);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + by, box.y + 120, { steps: 8 });
    await page.mouse.up();
  };
  const first = await title.textContent();
  await drag(-200);
  await expect(title).not.toHaveText(first);
  await page.getByRole('button', { name: 'Undo last swipe' }).click();
  await expect(title).toHaveText(first);
  await drag(200);
  await expect(title).not.toHaveText(first);
  const second = await title.textContent();
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await page.getByRole('button', { name: 'Skipped (1)' }).click();
  await expect(page.locator('main')).toContainText(second);
  await page.getByRole('button', { name: 'Bring back' }).click();
  await expect(page.locator('main')).toContainText('Nothing skipped.');
});

test('swipe: seen it ranks the show, and undo takes it back', async ({ page }) => {
  await page.goto('/');
  await nav(page, 'Discover');
  const title = page.locator('article.sw-card.front h3');
  const first = await title.textContent();
  await page.keyboard.press('ArrowUp');
  await page.getByRole('group', { name: 'Where does it rank?' }).getByRole('button', { name: 'S', exact: true }).click();
  await expect(title).not.toHaveText(first);
  await nav(page, 'Editor');
  await expect(tier(page, 'S').locator('.card')).toHaveCount(1);
  await nav(page, 'Discover');
  await page.keyboard.press('z');
  await nav(page, 'Editor');
  await expect(tier(page, 'S').locator('.card')).toHaveCount(0);
});

test('swipe: the rest of the story opens at once, main story apart from what is optional, all for Plan to Watch', async ({ page }) => {
  await seed(page, workspace(3, { pooled: 0 }));
  const show = (id, title, format, year) => ({ id: String(id), title, format, year, airing: 'FINISHED', genres: [], altTitles: [] });
  const c = Object.fromEntries([show(43, 'Shell', 'MOVIE', 1995), show(468, 'Shell 2', 'MOVIE', 2004), show(467, 'Shell Complex', 'TV', 2002), show(801, 'Shell Complex 2nd', 'TV', 2004), show(900, 'Shell Bonus', 'OVA', 1996)].map((s) => [s.id, s]));
  const g = { 43: { f: 'MOVIE', e: [['SEQUEL', '468'], ['ALTERNATIVE', '467'], ['SIDE_STORY', '900']] }, 468: { f: 'MOVIE', e: [['PREQUEL', '43']] }, 467: { f: 'TV', e: [['SEQUEL', '801'], ['ALTERNATIVE', '43']] }, 801: { f: 'TV', e: [['PREQUEL', '467']] }, 900: { f: 'OVA', e: [['PARENT', '43']] } };
  const asked = [];
  await page.route('**/api/anime?story=*', (r) => { asked.push(new URL(r.request().url()).searchParams.get('story')); return r.fulfill({ json: { g, c, missing: [] } }); });
  await page.route('https://graphql.anilist.co/**', (r) => r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: [media(43, { title: { romaji: 'Shell' }, format: 'MOVIE' })] } } } }));
  await page.addInitScript(() => localStorage.setItem('atl:swipe-deck', 'popular'));
  await page.goto('/');
  await nav(page, 'Discover');
  await expect(page.locator('article.sw-card.front h3')).toHaveText('Shell');
  await expect.poll(() => asked).toEqual(['43']); // fetched while the card is looked at
  await page.keyboard.press('ArrowUp');
  await page.getByLabel('Watch status').selectOption('watching');
  await page.getByRole('group', { name: 'Where does it rank?' }).getByRole('button', { name: 'S', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'More from “Shell”' });
  const [story, optional] = ['Main story', 'Optional'].map((name) => dialog.getByRole('region', { name }));
  await expect(story.getByRole('listitem')).toHaveText([/1\. Shell.*This one/, /2\. Shell 2/]);
  await expect(story.getByRole('checkbox')).toBeChecked();
  await expect(optional.getByRole('listitem')).toHaveText([/Shell ComplexTV · 2002/, /Shell Complex 2nd/, /Shell Bonus.*Side story/]);
  await expect(optional.getByRole('checkbox', { checked: true })).toHaveCount(0);
  await optional.getByRole('checkbox', { name: /Shell Bonus/ }).check();
  await dialog.getByRole('button', { name: 'Add 2 selected' }).click();
  await expect(page.getByText('2 added to Plan to Watch')).toBeVisible();
  const saved = await page.evaluate(() => { const ws = JSON.parse(localStorage.getItem('mal-tierlist-workspace-v2')); return { later: Object.keys(ws.watchlist).sort(), watching: Object.values(ws.lists)[0].items }; });
  expect(saved.later).toEqual(['468', '900']);
  expect(Object.values(saved.watching).filter((i) => i.status === 'watching').map((i) => i.id)).toEqual(['43']); // only the show itself
});

test('Wrapped image downloads as a PNG', async ({ page }) => {
  await seed(page, workspace(12));
  await page.goto('/');
  await nav(page, 'Play');
  await page.getByRole('button', { name: 'Anime Wrapped' }).click();
  await page.getByLabel('Year', { exact: true }).selectOption(String(new Date().getFullYear()));
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save as image' }).click()]);
  expect(download.suggestedFilename()).toBe('anime-wrapped.png');
  const stream = await download.createReadStream();
  const head = (await stream[Symbol.asyncIterator]().next()).value.subarray(0, 4);
  expect([...head]).toEqual([0x89, 0x50, 0x4e, 0x47]);
});

test('sync badge: saved, failed, offline and recovered', async ({ page, context }) => {
  let status = 200;
  let rev = 0;
  await page.route('**/api/me', (r) => r.fulfill({ json: { id: 7, name: 'tester' } }));
  await page.route('**/api/tierlist', (r) => {
    if (status === 0) return r.abort('internetdisconnected');
    if (r.request().method() === 'GET') return r.fulfill({ status: 404, json: {} });
    return r.fulfill(status === 200 ? { json: { rev: ++rev } } : { status, json: { error: 'storage unavailable' } });
  });
  await seed(page, workspace(3, { pooled: 3 }), 7);
  await page.goto('/');
  const badge = page.locator('.sync');
  await expect(badge).toHaveText('Saved to your account');
  status = 502;
  await page.getByRole('button', { name: '+ Add tier' }).click();
  await expect(badge).toContainText('Couldn’t save (storage unavailable)');
  status = 0;
  await page.getByRole('button', { name: '+ Add tier' }).click();
  await expect(badge).toContainText('Offline');
  status = 200;
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(badge).toHaveText('Saved to your account');
});

test('logged in: the list loads by itself, keeps removals, and drags from the docked tray without scrolling', async ({ page }) => {
  const items = Array.from({ length: 60 }, (_, i) => ({ id: String(1000 + i), title: `Mal ${i}`, status: 'completed', score: 8 }));
  await page.route('**/api/me', (r) => r.fulfill({ json: { id: 7, name: 'tester' } }));
  await page.route('**/api/tierlist', (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 404, json: {} }) : r.fulfill({ json: { rev: 1 } })));
  await page.route('**/api/mal?**', (r) => r.fulfill({ json: { items, next: null } }));
  await page.goto('/');
  await expect(page.getByText('60 anime')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load list' })).toHaveCount(0);

  expect(await page.evaluate(() => scrollY)).toBe(0);
  await pool(page).locator('.card').first().dragTo(tier(page, 'S'), { steps: 10 });
  await expect(tier(page, 'S').locator('.card')).toHaveCount(1);

  await pool(page).locator('.card').first().click({ button: 'right' });
  await page.getByRole('group', { name: 'Place the picked show' }).getByRole('button', { name: 'B', exact: true }).click();
  await expect(tier(page, 'B').locator('.card')).toHaveCount(1);

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Clear list' }).first().click();
  await page.getByRole('dialog', { name: 'Clear list?' }).getByRole('button', { name: 'Clear list' }).click();
  await page.waitForFunction(() => !history.state?.dialog);
  await page.reload();
  await page.getByRole('button', { name: 'Back', exact: true }).click(); // Settings is a page: back to the tier list
  await expect(page.getByTitle('Numbers of this tier list')).toContainText('0 anime');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Bring back 60 removed' }).click();
  await page.getByRole('button', { name: 'Load now' }).click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByTitle('Numbers of this tier list')).toContainText('60 anime');
});

test('library: quick ranking, shift-select, filters, rows and CSV', async ({ page }) => {
  await seed(page, workspace(300));
  await page.goto('/');
  await nav(page, 'Library');
  // Only the rows near the screen are drawn: far fewer than 300, and scrolling brings in later shows.
  await expect(page.locator('.library .entry').first()).toBeVisible();
  expect(await page.locator('.library .entry').count()).toBeLessThan(120);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.locator('.library .entry').filter({ hasText: 'Show 99' }).first()).toBeAttached();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.locator('.library .entry').first()).toBeInViewport();
  await expect(page.locator('.library .entry').filter({ hasText: 'Show 99' })).toHaveCount(0);

  const name = (await page.locator('.library .entry').first().getByRole('combobox', { name: /^Tier of/ }).getAttribute('aria-label'));
  const first = page.getByRole('combobox', { name, exact: true });
  await first.selectOption({ label: 'F' });
  await expect(first.locator('option:checked')).toHaveText('F');

  await page.locator('.library .pick').nth(0).click();
  await page.locator('.library .pick').nth(3).click({ modifiers: ['Shift'] });
  await expect(page.getByText('4 selected')).toBeVisible();
  await page.getByRole('button', { name: 'Deselect all' }).click();

  await page.getByRole('button', { name: /^Filters/ }).click();
  await page.getByLabel('Score', { exact: true }).selectOption('10');
  await expect(page.getByText('27 of 300 anime match · mean score 10.0')).toBeVisible();
  await page.getByRole('button', { name: 'Rows' }).click();
  await page.getByLabel('Group by').selectOption('tier');
  await expect(page.locator('.group-name').first()).toContainText('S');
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
  expect(file.suggestedFilename()).toBe('Test_list.csv');
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test('for you: spotlight, watch later stays off the board, seen it adds, mood filters', async ({ page }) => {
  await seed(page, workspace(12, { pooled: 0 }));
  const show = (n) => media(9000 + n, { title: { romaji: `Pick ${n}` }, genres: n % 2 ? ['Comedy'] : ['Action'], episodes: 12 });
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { query } = r.request().postDataJSON();
    const shows = Array.from({ length: 20 }, (_, i) => show(i + 1));
    const seeds = [{ ...media(1), relations: { edges: [] }, recommendations: { nodes: shows.map((m) => ({ mediaRecommendation: m })) } }];
    return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: query.includes('idMal_in') ? seeds : shows } } } });
  });
  await page.goto('/');
  await nav(page, 'For you');
  const hero = page.getByRole('article', { name: 'Spotlight' });
  const first = await hero.getByRole('heading').textContent();
  await hero.getByRole('button', { name: 'Watch later' }).click();
  await expect(hero.getByRole('heading')).not.toHaveText(first);
  await expect(page.getByRole('region', { name: 'Saved for later (1)' })).toContainText(first);
  const second = await hero.getByRole('heading').textContent();
  await hero.getByLabel('Add to my tier list as').selectOption('completed');
  await expect(hero.getByRole('heading')).not.toHaveText(second);
  await page.getByRole('button', { name: 'Light & funny' }).click();
  await expect(page.getByRole('heading', { name: /match your mood/ })).toBeVisible();
  await nav(page, 'Editor');
  await expect(page.getByText('13 anime')).toBeVisible();
  await expect(pool(page)).toContainText(second);
  await expect(pool(page)).not.toContainText(first);
  await nav(page, 'For you');
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test('adding a show brings its sequels and offers the OVA', async ({ page }) => {
  await seed(page, workspace(12, { pooled: 0 }));
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { query, variables } = r.request().postDataJSON();
    const named = (id, title, format = 'TV') => media(id, { title: { romaji: title }, format });
    let found = [];
    if (query.includes('idMal_in') && query.includes('relations') && !query.includes('recommendations')) {
      if (variables.ids.includes(9001)) found = [{ idMal: 9001, relations: { edges: [{ relationType: 'SEQUEL', node: named(9002, 'Season Two') }, { relationType: 'SIDE_STORY', node: named(9003, 'Bonus OVA', 'OVA') }] } }];
    } else if (query.includes('recommendations')) {
      found = [{ ...media(1), relations: { edges: [] }, recommendations: { nodes: [{ mediaRecommendation: named(9001, 'Season One') }] } }];
    }
    return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: found } } } });
  });
  await page.goto('/');
  await nav(page, 'For you');
  await page.getByRole('article', { name: 'Spotlight' }).getByLabel('Add to my tier list as').selectOption('completed');
  const dialog = page.getByRole('dialog', { name: 'More from “Season One”' });
  const story = dialog.getByRole('region', { name: 'Main story' });
  await expect(story.getByRole('checkbox', { name: /Season Two/ })).toBeChecked({ timeout: 15_000 });
  await expect(story).toContainText('This one'); // the show itself has its place in the order
  const bonus = dialog.getByRole('region', { name: 'Optional' }).getByRole('checkbox', { name: /Bonus OVA/ });
  await expect(bonus).not.toBeChecked();
  await bonus.check();
  await expect(dialog.getByLabel('Status for the selected')).toHaveValue('plan_to_watch');
  await dialog.getByRole('button', { name: 'Add 2 selected' }).click();
  await nav(page, 'Editor');
  await expect(pool(page)).toContainText('Season One');
  for (const title of ['Season Two', 'Bonus OVA']) await expect(pool(page)).not.toContainText(title);
  await nav(page, 'Library');
  await page.getByRole('button', { name: /^Plan to Watch/ }).click();
  const planned = page.locator('.library .entry');
  await expect(planned).toHaveCount(2);
  await planned.filter({ hasText: 'Season Two' }).getByRole('button', { name: /^Remove .* from your list$/ }).click();
  await page.getByRole('dialog', { name: /^Remove “/ }).getByRole('button', { name: 'Remove from list' }).click();
  await expect(planned).toHaveCount(1);
});

test('adding from the details returns to them after the sequel question', async ({ page }) => {
  const ws = workspace(12, { pooled: 0 });
  ws.watchlist = { 9001: { id: '9001', title: 'Season One', at: 1, en: true } };
  await seed(page, ws);
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { query, variables } = r.request().postDataJSON();
    const named = (id, title) => ({ ...media(id, { title: { romaji: title } }), relations: { edges: [] } });
    if (query.includes('Media(idMal')) return r.fulfill({ json: { data: { Media: named(variables.id, 'Season One') } } });
    const found = variables.ids?.includes(9001) ? [{ idMal: 9001, relations: { edges: [{ relationType: 'SEQUEL', node: named(9002, 'Season Two') }] } }] : [];
    return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: found } } } });
  });
  await page.goto('/');
  await nav(page, 'Library');
  await page.getByRole('button', { name: /^Plan to Watch/ }).click();
  await page.locator('.library .entry').getByRole('button', { name: /Season One/ }).first().click();
  const details = page.getByRole('article', { name: 'Season One' });
  await details.getByLabel('Add to my tier list as').selectOption('completed');
  const dialog = page.getByRole('dialog', { name: 'More from “Season One”' });
  await expect(dialog.getByRole('checkbox', { name: /Season Two/ })).toBeChecked({ timeout: 15_000 });
  await dialog.getByRole('button', { name: 'No thanks' }).click();
  await expect(details).toContainText('Completed · Not scored');
  await details.getByRole('button', { name: 'Find sequels and prequels' }).click();
  await expect(dialog.getByRole('checkbox', { name: /Season Two/ })).toBeChecked();
  await dialog.getByRole('button', { name: 'Add 1 selected' }).click();
  await details.getByRole('button', { name: 'Find sequels and prequels' }).click();
  await expect(page.getByText('No new sequels or prequels for “Season One”')).toBeVisible();
  await expect(details).toBeVisible();
});

test('sign-in screen: guests can continue, and can come back to it from Settings', async ({ page }) => {
  await page.goto('/#welcome');
  await expect(page.getByRole('button', { name: 'Log in with MyAnimeList' })).toBeVisible();
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 700 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole('button', { name: 'Continue without an account' }).click();
  await expect(page.getByRole('navigation')).toBeVisible();
  await expect(page.locator('header').getByRole('button')).toHaveCount(0);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Continue without an account' })).toBeVisible();
});

test('profile: avatar menu opens the profile and log out works', async ({ page }) => {
  await seed(page, workspace(60), 7);
  await page.route('**/api/me', (r) => r.fulfill({ json: { id: 7, name: 'tester' } }));
  await page.route('**/api/me?profile=1', (r) => r.fulfill({ json: { id: 7, name: 'tester', joined: '2020-03-01T00:00:00+00:00', statistics: { days: 42.5, episodes: 900, meanScore: 7.8, items: 60, rewatched: 3, statuses: { completed: 60 } } } }));
  await page.route('**/api/logout', (r) => r.fulfill({ json: { ok: true } }));
  await page.goto('/');
  await expect(page.getByRole('navigation').getByRole('button', { name: /Shortcuts/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('menuitem', { name: 'Profile' }).click();
  await expect(page.locator('.profile-head')).toContainText('tester');
  await expect(page.getByRole('region', { name: 'Achievements' })).toContainText('First steps');
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(page.getByRole('button', { name: 'Account' })).toBeVisible();
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await nav(page, 'Statistics');
  await expect(page.getByRole('region', { name: 'On MyAnimeList' })).toContainText('42.5');
  await page.getByRole('button', { name: 'Account' }).click();
  await page.locator('.avatar-menu').getByRole('menuitem', { name: 'Log out' }).click();
  await expect(page.getByRole('button', { name: 'Log in with MyAnimeList' })).toBeVisible();
});

test('discover: rankings, search and adding', async ({ page }) => {
  await seed(page, workspace(12, { pooled: 0 }));
  const entry = (id, title) => ({ id: String(id), title, altTitles: [], genres: ['Action'], mean: 9.1, rank: 1, position: 1, members: 5000, year: 2024, format: 'TV', synopsis: 'A story. '.repeat(20) });
  await page.route('**/api/anime?**', (r) => {
    const url = new URL(r.request().url());
    return r.fulfill({ json: { shows: [url.searchParams.has('q') ? entry(801, 'Found Show') : entry(800, 'Number One'), entry(1, 'Show 1')], next: null } });
  });
  await page.goto('/');
  await nav(page, 'Discover');
  await page.getByRole('button', { name: 'Rankings', exact: true }).click();
  await expect(page.locator('.ranking')).toContainText('Number One');
  await expect(page.locator('.ranking').getByLabel('Tier of Show 1')).toBeVisible();
  await page.getByRole('group', { name: 'Ranking' }).getByRole('button', { name: 'Movies' }).click();
  await expect(page.getByRole('heading', { name: /^Movies/ })).toBeVisible();
  await page.getByLabel('Search anime').fill('found');
  await expect(page.locator('.ranking')).toContainText('Found Show');
  await page.getByRole('button', { name: 'Watch later' }).first().click();
  await expect(page.getByRole('button', { name: 'Saved', exact: true }).first()).toBeVisible();
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test('discover: saving asks before adding the sequels', async ({ page }) => {
  await seed(page, workspace(12, { pooled: 0 }));
  const entry = { id: '8001', title: 'Saved Show', altTitles: [], genres: [], position: 1 };
  await page.route('**/api/anime?**', (r) => r.fulfill({ json: { shows: [entry], next: null } }));
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { variables } = r.request().postDataJSON();
    const found = variables.ids?.includes(8001) ? [{ idMal: 8001, relations: { edges: [{ relationType: 'SEQUEL', node: media(8002) }, { relationType: 'PREQUEL', node: media(8000) }] } }] : [];
    return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: found } } } });
  });
  await page.goto('/');
  await nav(page, 'Discover');
  await page.getByRole('button', { name: 'Rankings', exact: true }).click();
  await page.locator('.ranking').getByRole('button', { name: 'Watch later' }).click();
  const dialog = page.getByRole('dialog', { name: 'More from “Saved Show”' });
  await expect(dialog.getByRole('checkbox')).toHaveCount(2, { timeout: 15_000 });
  await dialog.getByRole('checkbox', { name: /Show 8000/ }).uncheck();
  await dialog.getByRole('button', { name: 'Add 1 selected' }).click();
  await nav(page, 'Library');
  await page.getByRole('button', { name: /^Plan to Watch/ }).click();
  await expect(page.locator('.library .entry')).toHaveCount(2);
});

test('removing a saved show asks about its sequels', async ({ page }) => {
  const ws = workspace(12, { pooled: 0 });
  for (const id of ['8000', '8001', '8002']) ws.watchlist[id] = { id, title: `Saga ${id}`, at: 1, en: true };
  await seed(page, ws);
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { variables } = r.request().postDataJSON();
    const found = variables.ids?.includes(8001) ? [{ idMal: 8001, relations: { edges: [{ relationType: 'SEQUEL', node: media(8002) }, { relationType: 'PREQUEL', node: media(8000) }] } }] : [];
    return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: found } } } });
  });
  await page.goto('/');
  await nav(page, 'Library');
  await page.getByRole('button', { name: /^Plan to Watch/ }).click();
  const saved = page.locator('.library .entry');
  await saved.filter({ hasText: 'Saga 8001' }).getByRole('button', { name: /^Remove .* from your list$/ }).click();
  await page.getByRole('dialog', { name: 'Remove “Saga 8001”?' }).getByRole('button', { name: 'Remove from list' }).click();
  const dialog = page.getByRole('dialog', { name: 'Also remove from “Saga 8001”?' });
  await expect(dialog.getByRole('checkbox')).toHaveCount(2, { timeout: 15_000 });
  await dialog.getByRole('checkbox', { name: /Saga 8000/ }).uncheck();
  await dialog.getByRole('button', { name: 'Remove 1 selected' }).click();
  await expect(saved).toHaveCount(1);
  await expect(saved).toContainText('Saga 8000');
});

test('removing a watched show from the Library asks about saved sequels', async ({ page }) => {
  const ws = workspace(2, { pooled: 0 });
  ws.watchlist['8002'] = { id: '8002', title: 'Saved Sequel', at: 1, en: true };
  await seed(page, ws);
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { variables } = r.request().postDataJSON();
    const found = variables.ids?.includes(1) ? [{ idMal: 1, relations: { edges: [{ relationType: 'SEQUEL', node: media(8002) }] } }] : [];
    return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: found } } } });
  });
  await page.goto('/');
  await nav(page, 'Library');
  await page.getByRole('checkbox', { name: 'Select Show 1', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Select Show 2', exact: true }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).last().click();
  await page.getByRole('button', { name: 'Remove from list' }).click();
  const dialog = page.getByRole('dialog', { name: 'Also remove from “2 removed shows”?' });
  await dialog.getByRole('button', { name: 'Remove 1 selected' }).click({ timeout: 15_000 });
  await expect(page.locator('.library .entry')).toHaveCount(0);
});

test('discover: genre browsing, filters, posters and ranking a show you have', async ({ page }) => {
  await seed(page, workspace(12, { pooled: 0 }));
  await page.route('**/api/anime?**', (r) => r.fulfill({ json: { shows: [{ id: '1', title: 'Show 1', altTitles: [], genres: [], mean: 9, position: 1 }, { id: '900', title: 'New One', altTitles: [], genres: [], mean: 6, position: 2 }], next: null } }));
  await page.goto('/');
  await nav(page, 'Discover');
  await page.getByRole('button', { name: 'Rankings', exact: true }).click();
  const rows = page.locator('.ranking li');
  await expect(rows).toHaveCount(2);
  await expect(page.getByText('You have 1 of these 2')).toBeVisible();
  await rows.first().getByLabel('Tier of Show 1').selectOption({ label: 'F' });
  await page.getByLabel('Score', { exact: true }).selectOption('8');
  await expect(rows).toHaveCount(1);
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await page.getByRole('button', { name: 'Posters' }).click();
  await expect(page.locator('.discover .rec')).toHaveCount(2);
  await page.getByRole('button', { name: 'Genre & year' }).click();
  await page.getByLabel('Genre', { exact: true }).selectOption('Comedy');
  await expect(page.locator('.discover .rec')).toHaveCount(5);
  await page.keyboard.press('Escape');
  await page.locator('h1').click();
  await page.keyboard.press('/');
  await expect(page.getByLabel('Search anime')).toBeFocused();
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test('discover: top rated keeps loading as you scroll and can start further down', async ({ page }) => {
  await seed(page, workspace(2, { pooled: 0 }));
  await page.route('**/api/anime?**', (r) => {
    const at = Number(new URL(r.request().url()).searchParams.get('offset'));
    const shows = Array.from({ length: 50 }, (_, i) => ({ id: String(2000 + at + i), title: `Rank ${at + i + 1}`, altTitles: [], genres: [], position: at + i + 1 }));
    return r.fulfill({ json: { shows, next: at + 50 } });
  });
  await page.goto('/');
  await nav(page, 'Discover');
  await page.getByRole('button', { name: 'Rankings', exact: true }).click();
  const rows = page.locator('.ranking li');
  await expect(rows).toHaveCount(50);
  await rows.last().scrollIntoViewIfNeeded();
  await expect.poll(() => rows.count()).toBeGreaterThanOrEqual(100);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByLabel('Start at rank').selectOption({ label: '#500' });
  await expect(rows.first()).toContainText('Rank 500');
});

test('discover: switching rankings shows only the chosen one', async ({ page }) => {
  await seed(page, workspace(2, { pooled: 0 }));
  await page.route('**/api/anime?**', (r) => {
    const url = new URL(r.request().url());
    const name = url.searchParams.get('ranking');
    const at = Number(url.searchParams.get('offset'));
    const base = { all: 3000, airing: 4000, movie: 5000 }[name];
    // MyAnimeList pages can overlap: the first entry of a page repeats the last of the one before.
    const shows = Array.from({ length: 50 }, (_, i) => ({ id: String(base + at + i - (at ? 1 : 0)), title: `${name} ${at + i + 1}`, altTitles: [], genres: [], position: at + i + 1 }));
    return r.fulfill({ json: { shows, next: at + 50 } });
  });
  await page.goto('/');
  await nav(page, 'Discover');
  await page.getByRole('button', { name: 'Rankings', exact: true }).click();
  const rows = page.locator('.ranking li');
  const pick = (label) => page.getByRole('group', { name: 'Ranking' }).getByRole('button', { name: label }).click();
  const scroll = async () => { await rows.last().scrollIntoViewIfNeeded(); await page.waitForTimeout(300); };
  const only = async (name) => {
    await expect(rows.first()).toContainText(`${name} 1`);
    const titles = await page.locator('.ranking .what > strong').allTextContents();
    expect(titles.filter((t) => !t.startsWith(name))).toEqual([]);
  };
  await expect(rows.first()).toContainText('all 1');
  for (const [label, name] of [['Top airing', 'airing'], ['Movies', 'movie'], ['Top rated', 'all'], ['Top airing', 'airing'], ['Movies', 'movie'], ['Top rated', 'all']]) {
    await pick(label);
    await only(name);
    await scroll();
    await only(name);
  }
});

test('seasonal views: search and an empty schedule', async ({ page }) => {
  await page.goto('/');
  await nav(page, 'Seasonal');
  await page.getByLabel('Find in this season').fill('#3');
  await expect(page.locator('.rec-grid > li')).toHaveCount(1);
  await page.getByRole('button', { name: 'Schedule' }).click();
  await expect(page.getByText(/No upcoming episodes here/)).toBeVisible();
});

test('swipe: decks, story, full screen and the end of a deck', async ({ page }) => {
  await page.goto('/');
  await nav(page, 'Discover');
  const card = page.locator('article.sw-card.front');
  await page.getByRole('group', { name: 'Deck' }).getByRole('button', { name: /This season/ }).click();
  await expect(card.locator('h3')).toContainText('#1');
  await expect(card.locator('.sw-story')).toHaveText('Text');
  await expect(card.getByRole('button', { name: 'All details' })).toBeVisible();
  await page.getByRole('button', { name: /Full screen/ }).click();
  await expect(page.locator('.sw.full')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.sw.full')).toHaveCount(0);
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(page.getByText('You reached the end of this deck.', { exact: false })).toBeVisible();
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await overflow(page), `swipe at ${width}px`).toBeLessThanOrEqual(0);
  }
});

test('tournament: knockout runs to a champion and turns into tiers', async ({ page }) => {
  await seed(page, workspace(8, { pooled: 8 }));
  await page.goto('/');
  await nav(page, 'Play');
  await page.getByRole('button', { name: /^Tournament/ }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByText(/Quarter-finals, match 1 of 4|Round of/)).toBeVisible();
  for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowLeft');
  await expect(page.getByText('Champion', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Turn this into tiers' }).click();
  await page.getByRole('button', { name: 'Apply to my board' }).click();
  await nav(page, 'Editor');
  await expect(pool(page).locator('.card')).toHaveCount(0);
});

test('profile: loose ends open the matching shows in the Library', async ({ page }) => {
  await seed(page, workspace(10, { pooled: 4 }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Account' }).first().click();
  await page.getByRole('menuitem', { name: 'Profile' }).or(page.getByRole('button', { name: 'Profile' })).first().click();
  await page.getByRole('button', { name: '4 unranked' }).click();
  await expect(page.getByText('4 of 10 anime match')).toBeVisible();
});

test('one card per series: movies join, the score counts only the main story, each board keeps its own places', async ({ page }) => {
  const ws = workspace(12);
  ws.watchlist['50'] = { id: '50', title: 'Show 50', at: 1, en: true };
  await seed(page, ws);
  // 1 -> 2 -> 50 are seasons (50 only saved for later); 3 is a side-story movie of 1.
  const node = (relationType, idMal, format = 'TV') => ({ relationType, node: { type: 'ANIME', idMal, format, relations: { edges: [] } } });
  const links = { 1: ['TV', [node('SEQUEL', 2), node('SIDE_STORY', 3, 'MOVIE')]], 2: ['TV', [node('PREQUEL', 1), node('SEQUEL', 50)]], 3: ['MOVIE', [node('PARENT', 1)]], 50: ['TV', [node('PREQUEL', 2)]] };
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { query, variables } = r.request().postDataJSON();
    const found = query.includes('idMal format relations')
      ? variables.ids.map((id) => ({ idMal: id, format: links[id]?.[0] ?? 'TV', relations: { edges: links[id]?.[1] ?? [] } }))
      : [];
    return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: found } } } });
  });
  await page.goto('/');
  await page.getByRole('group', { name: 'Seasons' }).getByRole('button', { name: 'One per series' }).click();
  const card = page.getByRole('button', { name: /^Show 1, 3 parts/ });
  // Seasons 1 and 2 sit in A and B, so the series lands in B; the movie in C is not counted.
  await expect(tier(page, 'B').getByRole('button', { name: /^Show 1, 3 parts/ })).toBeVisible({ timeout: 15_000 });
  await expect(card).toHaveAccessibleName(/score 1.5$/);
  await expect(page.locator('.board .card, .pool .card')).toHaveCount(10);

  await card.click();
  const dialog = page.getByRole('article', { name: 'Show 1' });
  await expect(dialog).toContainText('2 of 3 main story parts watched');
  await expect(dialog.locator('.part-list').first()).toContainText('Show 50');
  await expect(dialog.locator('.part-list').nth(1)).toContainText('Show 3');
  await dialog.getByRole('button', { name: 'Back' }).click();

  await card.dragTo(tier(page, 'S'), { steps: 10 });
  await expect(tier(page, 'S').getByRole('button', { name: /^Show 1, 3 parts/ })).toBeVisible();
  await page.waitForTimeout(100); // the drag library ignores clicks for a moment after a drop, faster than a person clicks
  await page.getByRole('group', { name: 'Seasons' }).getByRole('button', { name: 'Every season' }).click();
  await expect(tier(page, 'A').getByRole('button', { name: /^Show 1,/ })).toBeVisible();
  await expect(tier(page, 'S').getByRole('button', { name: /^Show 1,/ })).toHaveCount(0);
  await page.getByRole('group', { name: 'Seasons' }).getByRole('button', { name: 'One per series' }).click();
  await expect(tier(page, 'S').getByRole('button', { name: /^Show 1, 3 parts/ })).toBeVisible();

  await nav(page, 'Library');
  await page.getByRole('button', { name: 'One per series' }).click();
  await expect(page.getByRole('button', { name: 'All parts of Show 1' })).toBeVisible();
  await expect(page.locator('.series-entry')).toContainText('3 watched · 1 planned');
  await page.getByRole('button', { name: 'See all parts' }).click();
  await expect(page.getByRole('article', { name: 'Show 1' })).toContainText('Movies and extras');
});

test('a series being watched shows how many of its parts are on the list, on the board and in Currently watching', async ({ page }) => {
  const ws = workspace(4);
  const list = Object.values(ws.lists)[0];
  Object.assign(list.items['2'], { status: 'watching', progress: 3, episodes: 12 });
  const node = (relationType, idMal) => ({ relationType, node: { type: 'ANIME', idMal, format: 'TV', relations: { edges: [] } } });
  const links = { 1: [node('SEQUEL', 2)], 2: [node('PREQUEL', 1)] };
  await seed(page, ws);
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { query, variables } = r.request().postDataJSON();
    const found = query.includes('idMal format relations')
      ? variables.ids.map((id) => ({ idMal: id, format: 'TV', relations: { edges: links[id] ?? [] } })) : [];
    return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: found } } } });
  });
  await page.goto('/');
  const strip = page.getByRole('region', { name: 'Currently watching' });
  await expect(strip.locator('.parts-count')).toHaveCount(0); // seasons are separate until grouped
  await page.getByRole('group', { name: 'Seasons' }).getByRole('button', { name: 'One per series' }).click();
  await expect(strip.locator('.parts-count')).toHaveText('2', { timeout: 15_000 });
  await expect(page.locator('.board .card, .pool .card').filter({ hasText: 'Watching' }).locator('.parts')).toHaveText('2');
});

test('currently watching: two seasons of one series share a card when grouped, and fold out on request', async ({ page }) => {
  const ws = workspace(4);
  const list = Object.values(ws.lists)[0];
  Object.assign(list.items['1'], { status: 'watching', progress: 5, episodes: 12 });
  Object.assign(list.items['2'], { status: 'watching', progress: 2, episodes: 12 });
  const node = (relationType, idMal) => ({ relationType, node: { type: 'ANIME', idMal, format: 'TV', relations: { edges: [] } } });
  const links = { 1: [node('SEQUEL', 2)], 2: [node('PREQUEL', 1)] };
  await seed(page, ws);
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { query, variables } = r.request().postDataJSON();
    const found = query.includes('idMal format relations')
      ? variables.ids.map((id) => ({ idMal: id, format: 'TV', relations: { edges: links[id] ?? [] } })) : [];
    return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: found } } } });
  });
  await page.goto('/');
  const strip = page.getByRole('region', { name: 'Currently watching' });
  await expect(strip.locator('article.watch')).toHaveCount(2);
  await page.getByRole('group', { name: 'Seasons' }).getByRole('button', { name: 'One per series' }).click();
  await expect(strip.locator('article.watch')).toHaveCount(1, { timeout: 15_000 });
  await strip.getByRole('button', { name: /Also watching 1 more season/ }).click();
  await expect(strip.locator('article.watch')).toHaveCount(2);
});

test('sequels of finished shows: choose which to save, skip the rest, and the skipped are not mentioned again', async ({ page }) => {
  const ws = workspace(3);
  const edge = (relationType, idMal, title) => ({ relationType, node: { type: 'ANIME', idMal, format: 'TV', title: { romaji: title }, relations: { edges: [] } } });
  const links = { 1: [edge('SEQUEL', 99, 'Sequel 99')], 2: [edge('SEQUEL', 98, 'Sequel 98')] };
  await seed(page, ws);
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { query, variables } = r.request().postDataJSON();
    const ids = variables.ids ?? [];
    let found = [];
    if (query.includes('idMal format relations')) found = ids.map((id) => ({ idMal: id, format: 'TV', relations: { edges: (links[id] ?? []).map((e) => ({ ...e, node: { ...e.node, title: undefined } })) } }));
    else if (query.includes('title{romaji english}')) found = ids.map((id) => ({ idMal: id, title: { romaji: `Show ${id}` }, format: 'TV', relations: { edges: links[id] ?? [] } }));
    return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: found } } } });
  });
  await page.goto('/');
  const notice = page.getByRole('region', { name: 'New sequels' });
  await expect(notice).toHaveCount(0); // nothing is looked up until the series are grouped
  await page.getByRole('group', { name: 'Seasons' }).getByRole('button', { name: 'One per series' }).click();
  await expect(notice).toContainText('2 sequels of shows you watched are not on your list', { timeout: 15_000 });
  await notice.getByRole('button', { name: 'Choose which to add' }).click();
  const dialog = page.getByRole('dialog', { name: 'Sequels not on your list' });
  await expect(dialog.getByRole('checkbox', { name: 'Add Sequel 99' })).toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: 'Add Sequel 98' })).toBeChecked();
  await dialog.getByRole('checkbox', { name: 'Add the sequels of Show 2' }).uncheck(); // skip everything after Show 2
  await expect(dialog.getByRole('checkbox', { name: 'Add Sequel 98' })).not.toBeChecked();
  await dialog.getByRole('button', { name: 'Add 1 to Plan to Watch' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('mal-tierlist-workspace-v2')).watchlist))).toEqual(['99']);
  await expect(notice).toHaveCount(0); // the saved one and the skipped one are both settled
  await page.waitForFunction(() => !history.state?.dialog);
  await page.reload();
  await page.getByRole('group', { name: 'Seasons' }).getByRole('button', { name: 'One per series' }).click().catch(() => {});
  await page.waitForTimeout(1000);
  await expect(page.getByRole('region', { name: 'New sequels' })).toHaveCount(0);
});

test('details: binge time next to the name, and with the optional content saved in Plan to Watch', async ({ page }) => {
  const ws = workspace(3);
  ws.watchlist['20'] = { id: '20', title: 'Show 20 OVA', at: 1, en: true };
  const list = Object.values(ws.lists)[0];
  Object.assign(list.items['2'], { status: 'watching', progress: 5, episodes: 12 });
  await seed(page, ws);
  const near = (type, idMal, format, extra = {}) => ({ relationType: type, node: media(idMal, { format, title: { romaji: `Show ${idMal}` }, ...extra, relations: { edges: [] } }) });
  const edges = {
    1: [near('SIDE_STORY', 20, 'OVA', { episodes: 2, duration: 30 }), near('SIDE_STORY', 21, 'OVA', { episodes: 1, duration: 30 }), near('SEQUEL', 2, 'TV')],
    2: [near('SIDE_STORY', 21, 'OVA', { episodes: 1, duration: 30 })],
  };
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { query, variables } = r.request().postDataJSON();
    if (query.includes('Media(idMal')) return r.fulfill({ json: { data: { Media: media(variables.id, { episodes: 12, duration: 24, relations: { edges: edges[variables.id] ?? [] } }) } } });
    const found = (variables.ids ?? []).map((id) => media(id, { episodes: 12, duration: 24, relations: { edges: edges[id] ?? [] } }));
    return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: found } } } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: /^Show 1,/ }).click();
  const dialog = page.getByRole('article', { name: 'Show 1' });
  // 12 episodes of 24 minutes; the saved OVA (2 x 30) adds an hour. The OVA that is not saved does not count.
  await expect(dialog.getByLabel('Binge time 4h 48m')).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByLabel('Binge time with 1 optional: 5h 48m')).toBeVisible();
  await expect(dialog.getByLabel('Binge time 4h 48m')).toHaveAttribute('title', '12 episodes × 24 min');
  await expect(dialog.locator('.binge.left')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Back' }).click();

  // A show being watched also says how long is left; with nothing saved next to it there is just one badge.
  await page.getByRole('button', { name: /^Show 2,/ }).click();
  const second = page.getByRole('article', { name: 'Show 2' });
  await expect(second.getByLabel('Binge time 4h 48m')).toBeVisible({ timeout: 15_000 });
  await expect(second.locator('.binge.left')).toHaveText('2h 48m left'); // 7 episodes of 24 minutes
  await expect(second.locator('.binge.plus')).toHaveCount(0);
});

test('currently watching: +1 episode, the finale asks to complete, and IMDb ratings hide what is not watched', async ({ page }) => {
  const items = [
    { id: '5000', title: 'Almost Done', status: 'watching', score: 0, progress: 11, episodes: 12 },
    { id: '5001', title: 'Just Started', status: 'watching', score: 0, progress: 1, episodes: 3 },
    { id: '5002', title: 'Finished Show', status: 'completed', score: 8 },
  ];
  const writes = [];
  await page.route('**/api/me', (r) => r.fulfill({ json: { id: 7, name: 'tester' } }));
  await page.route('**/api/tierlist', (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 404, json: {} }) : r.fulfill({ json: { rev: 1 } })));
  await page.route('**/api/mal?**', (r) => r.fulfill({ json: { items, next: null } }));
  await page.route('**/api/mallist', (r) => {
    const body = r.request().postDataJSON();
    writes.push(body);
    return r.fulfill({ json: { status: body.status ?? 'watching', score: 0, progress: body.progress ?? 12 } });
  });
  await page.route('**/api/episodes?**', (r) => r.fulfill({ json: {
    found: true, imdb: 'tt1', title: 'Just Started', updatedAt: '2026-12-14T06:00:00Z', extras: [],
    seasons: [{ id: '5001', title: 'Just Started', n: 3, no: 1, part: null, name: null, also: null, episodes: [[8.4, 900, 'Pilot', 'tt11'], [9.1, 800, 'Twist', 'tt12'], [null, 0, null, 'tt13']] }],
  } }));
  await page.goto('/');
  // includeHidden: the page behind an open dialog is hidden from screen readers, and some checks look there.
  const strip = page.getByRole('region', { name: 'Currently watching', includeHidden: true });
  const done = strip.getByRole('article', { name: 'Almost Done', includeHidden: true });
  await expect(done).toContainText('Episode 11 of 12');
  await expect(done).toContainText('Finale in 1');

  await done.getByRole('button', { name: '+1 episode' }).click();
  const finish = page.getByRole('dialog', { name: 'You finished “Almost Done”' });
  await expect(finish).toBeVisible();
  await expect(done).toContainText('Episode 12 of 12');
  await finish.getByRole('button', { name: 'Mark Completed' }).click();
  await expect(page.getByRole('article', { name: 'Almost Done' })).toBeVisible();
  await expect.poll(() => writes).toEqual([{ id: '5000', progress: 12, onlyIfMissing: false }, { id: '5000', status: 'completed', onlyIfMissing: false }]);
  await page.getByRole('article', { name: 'Almost Done' }).getByRole('button', { name: 'Back' }).click();
  await expect(strip.getByRole('article', { name: 'Almost Done' })).toHaveCount(0);

  await strip.getByRole('article', { name: 'Just Started' }).getByRole('button', { name: 'Details of Just Started' }).click();
  const details = page.getByRole('article', { name: 'Just Started' });
  const ratings = details.getByRole('region', { name: 'Episode ratings' });
  await expect(details.getByRole('region', { name: 'Milestones' })).toContainText('1 of 3 episodes');
  const tracker = details.getByRole('region', { name: 'Episode tracking' });
  await expect(tracker).toContainText('Episode 1 of 3');
  await tracker.getByRole('button', { name: '+1 episode' }).click();
  await expect(tracker).toContainText('Episode 2 of 3');
  await expect.poll(() => writes.at(-1)).toEqual({ id: '5001', progress: 2, onlyIfMissing: false });
  await tracker.getByRole('button', { name: 'Back one episode' }).click();
  await expect(tracker).toContainText('Episode 1 of 3');
  await expect(ratings.getByLabel('Episode 1, 8.4 from 900 votes')).toContainText('8.4');
  const second = ratings.getByRole('img', { name: /^Episode 2, / });
  await expect(second).toHaveAccessibleName('Episode 2, hidden');
  await expect(ratings).toContainText('2 episodes you have not watched are hidden.');
  // The line above the episodes shows the best one watched, or the one that is pointed at.
  const line = ratings.locator('[data-info]');
  await expect(line).toContainText('Pilot');
  await expect(line).toContainText('Highest rated');
  await second.hover();
  await expect(line).toContainText('Not watched yet');
  await expect(ratings).not.toContainText('Twist');
  await expect(ratings).not.toContainText('9.1');
  await ratings.getByRole('button', { name: 'Show all' }).click();
  await second.hover();
  await expect(line).toContainText('Twist');
  await expect(line).toContainText('800 votes');
  await expect(second).toHaveAccessibleName('Episode 2, 9.1 from 800 votes');
  await expect(ratings.getByLabel('Episode 3, Not rated on IMDb yet')).toContainText('–');
  await ratings.getByRole('button', { name: 'Line' }).click();
  await expect(ratings.getByRole('img', { name: 'Episode ratings across the series' })).toBeVisible();
  await expect(ratings).toContainText('Information courtesy of IMDb');
});

test('episode ratings: every season with its own episodes, parts together, and the rest of the list counts', async ({ page }) => {
  const ws = workspace(3);
  const list = Object.values(ws.lists)[0];
  const [one, two, special] = Object.keys(list.items);
  Object.assign(list.items[one], { title: 'Season One', status: 'completed' });
  Object.assign(list.items[two], { title: 'Second Part', status: 'watching', progress: 1, episodes: 2 });
  Object.assign(list.items[special], { title: 'The Special', status: 'completed', format: 'OVA' });
  await page.route('**/api/episodes?**', (r) => r.fulfill({ json: {
    found: true, imdb: 'tt1', title: 'Parts', updatedAt: '2026-12-14T06:00:00Z',
    seasons: [
      { id: one, title: 'Season One', n: 1, no: 1, part: null, name: null, also: null, episodes: [[8.4, 900, 'A', 'tt1']] },
      { id: '999', title: 'First Part', n: 2, no: 2, part: 1, name: 'The Sea', also: null, episodes: [[8.1, 900, 'B', 'tt2'], [8.2, 900, 'C', 'tt3']] },
      { id: two, title: 'Second Part', n: 2, no: 2, part: 2, name: 'The Sea', also: 'The Shore', from: { imdb: 'tt9', title: 'The Shore' }, episodes: [[8.3, 900, 'D', 'tt4'], [9.9, 900, 'E', 'tt5']] },
      { id: '998', title: 'Elsewhere', n: 12, no: 3, part: null, name: 'Elsewhere', also: null, episodes: null },
    ],
    extras: [{ id: special, title: 'The Special', name: 'The Special', after: 2, episodes: [[7.5, 90, 'F', 'tt6']] }],
  } }));
  await seed(page, ws);
  await page.goto('/');
  await nav(page, 'Library');
  await page.getByRole('button', { name: 'Details of Second Part' }).first().click();
  let ratings = page.getByRole('article', { name: 'Second Part' }).getByRole('region', { name: 'Episode ratings' });
  await expect(ratings.getByRole('region')).toHaveCount(4); // three seasons and the specials
  await expect(ratings.getByRole('region', { name: 'Season 1' }).locator('[data-ep]')).toHaveCount(1);
  const season = ratings.getByRole('region', { name: 'Season 2' });
  await expect(season).toContainText('The Sea');
  await expect(season).toContainText('4 episodes');
  await expect(season.getByRole('group')).toHaveCount(2);
  await expect(season.getByRole('group', { name: 'Season 2 Part 2' }).locator('[data-ep]')).toHaveCount(2);
  await expect(ratings.getByLabel('Season 2 Part 1, episode 2, 8.2 from 900 votes')).toBeVisible(); // before the one being watched
  await expect(ratings.getByLabel('Season 2 Part 2, episode 1, 8.3 from 900 votes')).toBeVisible();
  await expect(ratings.getByLabel('Season 2 Part 2, episode 2, hidden')).toBeVisible();
  await expect(ratings.getByRole('region', { name: 'Season 3' })).toContainText('No ratings on IMDb yet.');
  await expect(ratings.getByLabel('The Special, 7.5 from 90 votes')).toBeVisible(); // watched, by its own entry
  await expect(ratings).toContainText('1 episode you have not watched is hidden.');
  await expect(ratings.getByRole('link', { name: 'IMDb' })).toHaveAttribute('href', 'https://www.imdb.com/title/tt9/episodes/'); // where this part is on IMDb
  await page.getByRole('article', { name: 'Second Part' }).getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Details of The Special' }).first().click();
  ratings = page.getByRole('article', { name: 'The Special' }).getByRole('region', { name: 'Episode ratings' });
  await expect(ratings.getByLabel('Season 2 Part 2, episode 1, 8.3 from 900 votes')).toBeVisible(); // seen, from the list
  await expect(ratings.getByLabel('Season 2 Part 2, episode 2, hidden')).toBeVisible(); // finishing a special does not reveal it
});

test('episode ratings: a long season opens a hundred at a time, at the episode being watched, and fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const ws = workspace(1);
  const item = Object.values(Object.values(ws.lists)[0].items)[0];
  Object.assign(item, { title: 'Endless', status: 'watching', progress: 150, episodes: 420 });
  await page.route('**/api/episodes?**', (r) => r.fulfill({ json: {
    found: true, imdb: 'tt1', title: 'Endless', updatedAt: '2026-12-14T06:00:00Z', extras: [],
    seasons: [{ id: item.id, title: 'Endless', n: 420, no: 1, part: null, name: null, also: null, open: true, episodes: Array.from({ length: 420 }, (_, i) => [7 + (i % 30) / 10, 900, `Tale ${i + 1}`, `tt${i}`]) }],
  } }));
  await seed(page, ws);
  await page.goto('/');
  await nav(page, 'Library');
  await page.getByRole('button', { name: 'Details of Endless' }).first().click();
  const ratings = page.getByRole('article', { name: 'Endless' }).getByRole('region', { name: 'Episode ratings' });
  await expect(ratings).toContainText('420 episodes · airing');
  const blocks = ratings.getByRole('button', { name: /^Episodes / });
  await expect(blocks).toHaveCount(4);
  await expect(ratings.getByRole('button', { name: /^Episodes 101–200/ })).toHaveAttribute('aria-expanded', 'true');
  await expect(ratings.locator('[data-ep]')).toHaveCount(100);
  await expect(ratings.locator('[data-here]')).toHaveAccessibleName('Episode 150, 9.9 from 900 votes');
  await ratings.getByRole('button', { name: /^Episodes 301–420/ }).click();
  await expect(ratings.locator('[data-ep]')).toHaveCount(220);
  await ratings.getByRole('button', { name: /^Episodes 101–200/ }).click();
  await expect(ratings.locator('[data-ep]')).toHaveCount(120);
  const box = await ratings.boundingBox();
  const wide = await ratings.locator('[data-ep]').evaluateAll((els, right) => els.filter((el) => el.getBoundingClientRect().right > right + 1 || el.scrollWidth > el.clientWidth).length, box.x + box.width);
  expect(wide).toBe(0);
});

test('alternative versions: the person decides, the pair shares a tier and stays side by side', async ({ page }) => {
  await seed(page, workspace(12));
  const other = { 1: 2, 2: 1 };
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { query, variables } = r.request().postDataJSON();
    if (!query.includes('Media(idMal')) return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: [] } } } });
    const edges = other[variables.id] ? [{ relationType: 'ALTERNATIVE', node: { type: 'ANIME', idMal: other[variables.id], title: { romaji: `Show ${other[variables.id]}` }, synonyms: [] } }] : [];
    return r.fulfill({ json: { data: { Media: media(variables.id, { relations: { edges } }) } } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: /^Show 1,/ }).click();
  const details = page.getByRole('article', { name: 'Show 1' });
  const card = details.getByRole('region', { name: 'Alternative versions' });
  // Show 1 is ranked in A and Show 2 in B: nothing moves until the person says where both go.
  await expect(card).toContainText('Same show to you?');
  await expect(tier(page, 'A').locator('.card.twin')).toHaveCount(0);
  await card.getByRole('button', { name: 'Count as one in B' }).click();
  await expect(card).toContainText('Counts as one item with this show.');
  await page.keyboard.press('Escape');
  await expect(page.locator('main')).toHaveAttribute('data-view', 'editor');
  const names = await tier(page, 'B').locator('.card').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label').split(',')[0]));
  expect(names.slice(0, 2)).toEqual(['Show 1', 'Show 2']);
  await expect(tier(page, 'B').locator('.card.twin')).toHaveCount(2);
  await expect(tier(page, 'A').locator('.card.twin')).toHaveCount(0);

  // Placing one places both.
  await page.getByRole('button', { name: /^Show 2,/ }).click();
  await page.getByRole('article', { name: 'Show 2' }).getByRole('region', { name: 'On your list' }).getByRole('button', { name: 'S', exact: true }).click();
  await expect(tier(page, 'S').locator('.card.twin')).toHaveCount(2);
  await expect(tier(page, 'B').locator('.card.twin')).toHaveCount(0);
  await page.waitForFunction(() => !history.state?.dialog); // closing the details goes one step back; a reload would cut that off
  await page.reload();
  await expect(tier(page, 'S').locator('.card.twin')).toHaveCount(2);

  // Separate them again.
  await page.getByRole('button', { name: /^Show 1,/ }).click();
  await page.getByRole('article', { name: 'Show 1' }).getByRole('button', { name: 'Separate them' }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.card.twin')).toHaveCount(0);
});

test('alternative versions: the review in Settings lists the pairs AniList names', async ({ page }) => {
  await seed(page, workspace(12));
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { query, variables } = r.request().postDataJSON();
    const node = (idMal) => ({ type: 'ANIME', idMal, format: 'TV', relations: { edges: [] } });
    const found = query.includes('idMal format relations')
      ? variables.ids.map((id) => ({ idMal: id, format: 'TV', relations: { edges: id === 3 ? [{ relationType: 'ALTERNATIVE', node: node(4) }, { relationType: 'ALTERNATIVE', node: node(900) }] : [] } }))
      : [];
    return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: found } } } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Alternative versions' }).click();
  const dialog = page.getByRole('dialog', { name: 'Alternative versions' });
  // Only pairs where both shows are on the list: 900 is not.
  await expect(dialog.locator('.alt-list li')).toHaveCount(1, { timeout: 15_000 });
  await expect(dialog.locator('.alt-list li')).toContainText('Show 3');
  await expect(dialog.locator('.alt-list li')).toContainText('Show 4');
  await dialog.getByRole('button', { name: /^Count as one in/ }).first().click();
  await expect(dialog.getByText('Counts as one', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Separate them' }).click();
  await expect(dialog.getByText('Counts as one', { exact: true })).toHaveCount(0);
});

test('remove: only Plan to Watch cards have the corner button, with a confirmation; the details can remove a listed show', async ({ page }) => {
  const ws = workspace(12);
  ws.watchlist['8000'] = { id: '8000', title: 'Saga 8000', at: 1, en: true };
  await seed(page, ws);
  await page.goto('/');
  await nav(page, 'Library');
  // Watched shows have no corner button.
  await expect(page.locator('.library .entry').filter({ hasText: 'Show 3' }).first()).toBeVisible();
  await expect(page.locator('.library .entry:not(:has-text("Saga")) .entry-remove')).toHaveCount(0);
  await page.getByRole('button', { name: /^Plan to Watch/ }).click();
  const entry = page.locator('.library .entry').filter({ hasText: 'Saga 8000' });
  await entry.getByRole('button', { name: 'Remove Saga 8000 from your list' }).click();
  const confirm = page.getByRole('dialog', { name: 'Remove “Saga 8000”?' });
  await expect(confirm).toContainText('You are not logged in, so nothing changes on MyAnimeList or AniList.');
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(entry).toBeVisible();
  await entry.getByRole('button', { name: 'Remove Saga 8000 from your list' }).click();
  await confirm.getByRole('button', { name: 'Remove from list' }).click();
  await expect(page.locator('.library .entry').filter({ hasText: 'Saga 8000' })).toHaveCount(0);

  await nav(page, 'Editor');
  await page.getByRole('button', { name: /^Show 4,/ }).click();
  await page.getByRole('article', { name: 'Show 4' }).getByRole('button', { name: 'Remove from list' }).click();
  await page.getByRole('dialog', { name: 'Remove “Show 4” from your list?' }).getByRole('button', { name: 'Remove from list' }).click();
  await expect(page.getByRole('button', { name: /^Show 4,/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: /^Show 4,/ })).toHaveCount(1);
});

test('removing a show only offers its saved sequels, never ones that are watched or being watched', async ({ page }) => {
  const ws = workspace(12, { pooled: 0 });
  const list = Object.values(ws.lists)[0];
  list.items['8002'] = { id: '8002', title: 'Saga 8002', status: 'watching', score: 0, en: true };
  list.pool.push('8002');
  ws.watchlist['8000'] = { id: '8000', title: 'Saga 8000', at: 1, en: true };
  ws.watchlist['8002'] = { id: '8002', title: 'Saga 8002', at: 1, en: true }; // stale copy of a show that is on the list
  list.items['8001'] = { id: '8001', title: 'Saga 8001', status: 'completed', score: 0, en: true };
  list.pool.push('8001');
  await seed(page, ws);
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { variables } = r.request().postDataJSON();
    const found = variables.ids?.includes(8001) ? [{ idMal: 8001, relations: { edges: [{ relationType: 'SEQUEL', node: media(8002) }, { relationType: 'PREQUEL', node: media(8000) }] } }] : [];
    return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: found } } } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: /^Saga 8001,/ }).click();
  await page.getByRole('article', { name: 'Saga 8001' }).getByRole('button', { name: 'Remove from list' }).click();
  await page.getByRole('dialog', { name: 'Remove “Saga 8001” from your list?' }).getByRole('button', { name: 'Remove from list' }).click();
  const dialog = page.getByRole('dialog', { name: 'Also remove from “Saga 8001”?' });
  await expect(dialog.getByRole('checkbox')).toHaveCount(1, { timeout: 15_000 });
  await expect(dialog.getByRole('checkbox', { name: /Saga 8000/ })).toBeChecked();
  await expect(page.getByRole('button', { name: /^Saga 8002,/, includeHidden: true })).toHaveCount(1); // still on the list, still watching
});

test('logged in: removing a watched show from the details also deletes it from MyAnimeList, after a confirmation', async ({ page }) => {
  await seed(page, workspace(12), 7);
  await page.route('**/api/me', (r) => r.fulfill({ json: { id: 7, name: 'tester' } }));
  await page.route('**/api/tierlist', (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 404, json: {} }) : r.fulfill({ json: { rev: 1 } })));
  await page.route('**/api/mal?**', (r) => r.fulfill({ json: { items: [], next: null } }));
  const writes = [];
  await page.route('**/api/mallist', (r) => { writes.push(r.request().postDataJSON()); return r.fulfill({ json: { removed: true } }); });
  await page.goto('/');
  await page.getByRole('button', { name: /^Show 3,/ }).click();
  await page.getByRole('article', { name: 'Show 3' }).getByRole('button', { name: 'Remove from list' }).click();
  const ask = page.getByRole('dialog', { name: 'Remove “Show 3” from your list and MyAnimeList?' });
  await expect(ask).toContainText('deleted from your MyAnimeList');
  await expect(ask).toContainText('cannot be undone');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  expect(writes).toEqual([]);
  await page.getByRole('article', { name: 'Show 3' }).getByRole('button', { name: 'Remove from list' }).click();
  await ask.getByRole('button', { name: 'Remove from list' }).click();
  await expect(page.getByRole('button', { name: /^Show 3,/ })).toHaveCount(0);
  await expect.poll(() => writes).toEqual([{ id: '3', remove: true, everything: true }]);
});

test('preferences follow the account: a device setting goes up, and the account\'s comes down on another device', async ({ page, browser }) => {
  const saved = [];
  let remote = null;
  const wire = async (p) => {
    await p.route('**/api/me', (r) => r.fulfill({ json: { id: 7, name: 'tester' } }));
    await p.route('**/api/mal?**', (r) => r.fulfill({ json: { items: [], next: null } }));
    await p.route('**/api/tierlist', (r) => {
      if (r.request().method() === 'GET') return remote ? r.fulfill({ json: { rev: 3, workspace: remote } }) : r.fulfill({ status: 404, json: {} });
      saved.push(JSON.parse(gunzipSync(r.request().postDataBuffer()).toString()).workspace); // the app sends it compressed
      return r.fulfill({ json: { rev: 4 } });
    });
  };
  // This device already had a preference of its own: it goes to the account once the account's copy is in.
  await wire(page);
  await page.addInitScript(() => { if (!localStorage.getItem('atl:lib-view')) localStorage.setItem('atl:lib-view', 'rows'); });
  await page.goto('/');
  await expect.poll(() => saved.at(-1)?.prefs?.['lib-view']?.v, { timeout: 15_000 }).toBe('rows');
  // Changing one is saved too.
  await nav(page, 'Library');
  await page.getByRole('button', { name: 'Posters' }).click();
  await expect.poll(() => saved.at(-1)?.prefs?.['lib-view']?.v, { timeout: 15_000 }).toBe('grid');

  // Another browser, with a different local value and the account's copy.
  remote = saved.at(-1);
  const other = await (await browser.newContext()).newPage();
  await wire(other);
  await other.addInitScript(() => { localStorage.setItem('atl:guest', '1'); if (!localStorage.getItem('atl:lib-view')) localStorage.setItem('atl:lib-view', 'rows'); });
  await other.goto('/');
  await other.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Library' }).click();
  await expect(other.getByRole('button', { name: 'Posters' })).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 });
  await expect.poll(() => other.evaluate(() => localStorage.getItem('atl:lib-view'))).toBe('grid');
});
