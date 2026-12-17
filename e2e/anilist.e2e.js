import { expect, media, seed, test, workspace } from './helpers.js';

const TOKEN = 'tok'.repeat(10);

test('AniList login: the token from AniList logs in, and the address is cleaned', async ({ page }) => {
  const posted = [];
  await page.route('**/api/callback', async (r) => { posted.push(r.request().postDataJSON()); return r.fulfill({ json: { ok: true } }); });
  await page.goto(`/#access_token=${TOKEN}&token_type=Bearer&expires_in=31536000`);
  await expect.poll(() => posted.length).toBe(1);
  expect(posted[0]).toEqual({ anilist: TOKEN, link: false });
  await expect.poll(() => page.url()).not.toContain('access_token');
});

test('AniList login: the login screen offers it, and says why a login failed', async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem('atl:guest'));
  await page.goto('/?login=failed&why=AniList%20did%20not%20accept%20this%20login.#welcome');
  await expect(page.getByRole('alert')).toHaveText('AniList did not accept this login.');
  await expect(page.getByRole('button', { name: 'Log in with AniList' })).toBeVisible();
});

test('linked accounts: both lists are made the same, and Settings shows both logins', async ({ page }) => {
  await page.route('**/api/me', (r) => r.fulfill({ json: { id: 7, name: 'tester', mal: { id: 7, name: 'tester' }, ani: { id: 55, name: 'aniTester' }, main: 'mal' } }));
  await page.route('**/api/tierlist', (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 404, json: {} }) : r.fulfill({ json: { rev: 1 } })));
  await page.route('**/api/mal?**', (r) => r.fulfill({ json: { next: null, items: [
    { id: '1', title: 'Show 1', status: 'completed', score: 9, progress: 12, updated: 1000 },
    { id: '2', title: 'Show 2', status: 'watching', score: 0, progress: 2, updated: 9000000000000 },
  ] } }));
  const malWrites = [];
  await page.route('**/api/mallist', async (r) => { malWrites.push(r.request().postDataJSON()); return r.fulfill({ json: { status: 'completed', score: 7 } }); });
  const mutations = [];
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { query } = r.request().postDataJSON();
    if (query.includes('MediaListCollection')) {
      expect(r.request().headers().authorization).toBe(`Bearer ${TOKEN}`);
      return r.fulfill({ json: { data: { MediaListCollection: { hasNextChunk: false, lists: [{ isCustomList: false, entries: [
        { id: 900, status: 'CURRENT', score: 0, progress: 1, updatedAt: 10, media: { id: 202, idMal: 2, episodes: 12, title: { english: 'Show 2' } } },
        { id: 901, status: 'COMPLETED', score: 70, progress: 12, updatedAt: 10, completedAt: { year: 2024, month: 5, day: 6 }, media: { id: 303, idMal: 3, episodes: 12, title: { english: 'Show 3' } } },
      ] }] } } } });
    }
    if (query.startsWith('mutation')) { mutations.push(query); return r.fulfill({ json: { data: { s0: { id: 1 } } } }); }
    if (query.includes('idMal_in')) return r.fulfill({ json: { data: { Page: { media: [{ id: 101, idMal: 1 }] } } } });
    return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: [] }, Media: media(1) } } });
  });
  await seed(page, workspace(0), 7);
  await page.addInitScript((t) => localStorage.setItem('atl:anilist-token', t), TOKEN);
  await page.goto('/');
  await expect.poll(() => mutations.length, { timeout: 20000 }).toBeGreaterThan(0);
  expect(mutations.join(' ')).toContain('SaveMediaListEntry(mediaId:101,status:COMPLETED,scoreRaw:90,progress:12)');
  expect(mutations.join(' ')).toContain('SaveMediaListEntry(mediaId:202,status:CURRENT,scoreRaw:0,progress:2)');
  await expect.poll(() => malWrites.length, { timeout: 20000 }).toBe(1);
  expect(malWrites[0]).toEqual({ id: '3', status: 'completed', score: 7, progress: 12, finished: '2024-05-06' });
  await expect(page.getByRole('status').filter({ hasText: 'MyAnimeList and AniList synced' })).toContainText('2 to AniList, 1 to MyAnimeList');

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dlg = page.getByRole('dialog', { name: 'Settings' });
  await expect(dlg.locator('.login-row').first()).toContainText('MyAnimeList · tester');
  await expect(dlg.locator('.login-row').nth(1)).toContainText('AniList · aniTester');
  await expect(dlg.getByRole('button', { name: 'Unlink' })).toHaveCount(1);
});

test('AniList-only account: its list loads into the app, and edits go to AniList', async ({ page }) => {
  await page.route('**/api/me', (r) => r.fulfill({ json: { id: 'al-55', name: 'aniTester', mal: null, ani: { id: 55, name: 'aniTester' }, main: 'ani' } }));
  await page.route('**/api/tierlist', (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 404, json: {} }) : r.fulfill({ json: { rev: 1 } })));
  let malCalls = 0;
  await page.route('**/api/mal?**', (r) => { malCalls += 1; return r.fulfill({ status: 401, json: {} }); });
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { query } = r.request().postDataJSON();
    if (query.includes('MediaListCollection')) {
      return r.fulfill({ json: { data: { MediaListCollection: { hasNextChunk: false, lists: [{ isCustomList: false, entries: [
        { id: 901, status: 'COMPLETED', score: 80, progress: 12, updatedAt: 10, media: { id: 303, idMal: 3, episodes: 12, title: { english: 'Show 3' } } },
      ] }] } } } });
    }
    return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: [] }, Media: media(3) } } });
  });
  await page.addInitScript((t) => localStorage.setItem('atl:anilist-token', t), TOKEN);
  await page.goto('/');
  await expect(page.getByText('1 anime')).toBeVisible();
  expect(malCalls).toBe(0);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dlg = page.getByRole('dialog', { name: 'Settings' });
  await expect(dlg.getByRole('button', { name: 'Link MyAnimeList' })).toBeVisible();
  await expect(dlg.getByText('Main login')).toBeVisible();
});

test('details show the characters, their voice actors and the staff; the profile shows AniList recommendations', async ({ page }) => {
  const ws = workspace(6);
  for (const item of Object.values(Object.values(ws.lists)[0].items)) Object.assign(item, { status: 'completed', score: 9 });
  await seed(page, ws);
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { query, variables } = r.request().postDataJSON();
    if (query.includes('voiceActors')) {
      return r.fulfill({ json: { data: { Page: { media: variables.ids.map((id) => ({
        idMal: id, tags: [], studios: { edges: [] },
        staff: { edges: [{ role: 'Director', node: { id: 1, name: { full: 'Dir Ector' } } }, { role: 'Storyboard (eps 1)', node: { id: 1, name: { full: 'Dir Ector' } } }] },
        characters: { edges: [{ role: 'MAIN', node: { id: 2, name: { full: 'Main Hero' } }, voiceActors: [{ id: 3, name: { full: 'Voice Person' } }] }] },
      })) } } } });
    }
    if (query.includes('recommendations(perPage:6')) {
      return r.fulfill({ json: { data: { Page: { media: variables.ids.map((id) => ({
        ...media(id), relations: { edges: [] }, recommendations: { nodes: [{ mediaRecommendation: media(900) }, { mediaRecommendation: media(Number(variables.ids[0])) }] },
      })) } } } });
    }
    if (query.includes('Media(idMal')) return r.fulfill({ json: { data: { Media: media(variables.id) } } });
    return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: [] } } } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: /^Show 1, / }).click();
  const dlg = page.getByRole('dialog', { name: 'Show 1' });
  await expect(dlg.getByRole('region', { name: 'Characters' })).toContainText('Main Hero');
  await expect(dlg.getByRole('region', { name: 'Characters' })).toContainText('Voice Person');
  await expect(dlg.getByRole('region', { name: 'Staff' })).toContainText('Director, Storyboard');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Account' }).first().click();
  await page.getByRole('menuitem', { name: 'Profile' }).or(page.getByRole('button', { name: 'Profile' })).first().click();
  const recs = page.locator('#p-recs');
  await expect(recs.getByRole('button', { name: 'Details of Show 900' })).toBeVisible();
  await expect(recs).toContainText('Because you liked');
  await expect(recs.getByRole('button', { name: /Details of Show [1-6]$/ })).toHaveCount(0); // already on the list
});

test('profile: links AniList from the top, then shows the AniList profile', async ({ page }) => {
  let linked = false;
  await page.route('**/api/me', (r) => r.fulfill({ json: { id: 7, name: 'tester', mal: { id: 7, name: 'tester' }, ani: linked ? { id: 55, name: 'aniTester' } : null, main: 'mal' } }));
  await page.route('**/api/tierlist', (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 404, json: {} }) : r.fulfill({ json: { rev: 1 } })));
  await page.route('https://anilist.co/**', (r) => r.fulfill({ contentType: 'text/html', body: '<p>AniList login</p>' }));
  await seed(page, workspace(3), 7);
  const openProfile = async () => {
    await page.getByRole('button', { name: 'Account' }).first().click();
    await page.getByRole('menuitem', { name: 'Profile' }).or(page.getByRole('button', { name: 'Profile' })).first().click();
  };
  await page.goto('/');
  await openProfile();
  await page.locator('.profile-head').getByRole('button', { name: 'Link AniList' }).click();
  await page.waitForURL(/anilist\.co\/api\/v2\/oauth\/authorize\?client_id=60445&response_type=token/);
  expect(await page.evaluate(() => sessionStorage.getItem('atl:anilist-link'))).toBe(null); // another site: its own storage

  linked = true;
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { query } = r.request().postDataJSON();
    if (query.includes('User(id')) return r.fulfill({ json: { data: { User: { name: 'aniTester', createdAt: 1600000000, avatar: { large: null }, statistics: { anime: { count: 42, episodesWatched: 500, minutesWatched: 14400, meanScore: 78.5 } } } } } });
    if (query.includes('MediaListCollection')) return r.fulfill({ json: { data: { MediaListCollection: { hasNextChunk: false, lists: [] } } } });
    return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: [] } } } });
  });
  await page.goto('/');
  await openProfile();
  const head = page.locator('.profile-head');
  await expect(head.getByRole('link', { name: /AniList profile/ })).toHaveAttribute('href', 'https://anilist.co/user/aniTester');
  await expect(head).toContainText('AniList: aniTester · since 2020 · 42 anime · 10.0 days · mean score 7.8');
  await expect(head.getByRole('button', { name: 'Link AniList' })).toHaveCount(0);
});

test('back from linking AniList: the page says so, cleans the address, and syncs', async ({ page }) => {
  await page.route('**/api/me', (r) => r.fulfill({ json: { id: 7, name: 'tester', mal: { id: 7, name: 'tester' }, ani: { id: 55, name: 'aniTester' }, main: 'mal' } }));
  await page.route('**/api/tierlist', (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 404, json: {} }) : r.fulfill({ json: { rev: 1 } })));
  await page.route('**/api/mal?**', (r) => r.fulfill({ json: { next: null, items: [{ id: '1', title: 'Show 1', status: 'completed', score: 8, progress: 12, updated: 1000 }] } }));
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { query } = r.request().postDataJSON();
    if (query.includes('MediaListCollection')) return r.fulfill({ json: { data: { MediaListCollection: { hasNextChunk: false, lists: [] } } } });
    if (query.includes('{id idMal}')) return r.fulfill({ json: { data: { Page: { media: [{ id: 101, idMal: 1 }] } } } });
    if (query.startsWith('mutation')) return r.fulfill({ json: { data: { s0: { id: 1 } } } });
    return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: [] } } } });
  });
  await page.addInitScript((t) => localStorage.setItem('atl:anilist-token', t), TOKEN);
  await page.goto('/?linked=ani');
  await expect(page.getByRole('status').filter({ hasText: 'AniList is linked' }).or(page.getByRole('status').filter({ hasText: 'synced' })).first()).toBeVisible();
  await expect.poll(() => page.url()).not.toContain('linked=');
  await expect(page.getByRole('status').filter({ hasText: 'MyAnimeList and AniList synced: 1 to AniList' })).toBeVisible({ timeout: 20000 });
});
