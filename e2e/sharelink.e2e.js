import { expect, seed, test, workspace } from './helpers.js';

const SNAP = {
  v: 1, title: 'Friend list', by: 'sam', at: Date.UTC(2026, 5, 1),
  tiers: [
    { name: 'S', color: '#ff7f7f', items: [{ id: '1', title: 'Alpha', score: 9 }, { id: '2', title: 'Beta' }] },
    { name: 'A', color: '#ffbf7f', items: [{ id: '3', title: 'Gamma' }] },
  ],
};

test('share link: publish from the editor, copy it, update and stop sharing', async ({ page }) => {
  const calls = [];
  await seed(page, workspace(12), '7');
  await page.route('**/api/me', (r) => r.fulfill({ json: { id: 7, name: 'tester' } }));
  await page.route('**/api/tierlist', (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 404, json: {} }) : r.fulfill({ json: { rev: 1 } })));
  await page.route('**/api/mal?**', (r) => r.fulfill({ json: { items: [], next: null } }));
  await page.route('**/api/share**', (r) => {
    const req = r.request();
    calls.push(`${req.method()} ${new URL(req.url()).search}`);
    if (req.method() === 'GET') return r.fulfill({ json: { shares: {} } });
    if (req.method() === 'PUT') { calls.push(req.postDataJSON()); return r.fulfill({ json: { id: 'abcdefghij12' } }); }
    return r.fulfill({ json: { removed: true } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Share link' }).click();
  const dialog = page.getByRole('dialog', { name: 'Share a link' });
  await dialog.getByLabel('Show my scores').check();
  await dialog.getByRole('button', { name: 'Create link' }).click();
  await expect(dialog.getByLabel('Your link')).toHaveValue(/\/\?share=abcdefghij12$/);
  const sent = calls.find((c) => typeof c === 'object');
  expect(sent).toMatchObject({ title: 'Test list', showName: false });
  expect(sent.tiers.length).toBeGreaterThan(0);
  expect(sent.tiers.flatMap((t) => t.items).some((i) => i.score)).toBe(true);
  await expect(dialog.getByRole('button', { name: 'Update link' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Stop sharing' }).click();
  await expect(dialog.getByRole('button', { name: 'Create link' })).toBeVisible();
  expect(calls).toContain('DELETE ?list=' + sent.listId);
});

test('share link: a guest is asked to log in first', async ({ page }) => {
  await seed(page, workspace(12));
  await page.goto('/');
  await page.getByRole('button', { name: 'Share link' }).click();
  await expect(page.getByRole('dialog', { name: 'Share a link' })).toContainText('needs your MyAnimeList login');
});

test('a shared list opens without logging in, and can be remixed and saved as an image', async ({ page }) => {
  await page.route('**/api/share?id=*', (r) => r.fulfill({ json: SNAP }));
  await page.goto('/?share=abcdefghij12');
  await expect(page.getByRole('heading', { name: 'Friend list' })).toBeVisible();
  await expect(page.getByText(/Shared tier list by sam/)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Tier S' }).getByRole('link')).toHaveCount(2);
  await expect(page.getByText('9', { exact: true })).toBeVisible(); // a score they chose to show

  await page.getByRole('button', { name: 'Remix it' }).click();
  await page.getByRole('button', { name: 'Alpha' }).click();
  await page.getByRole('group', { name: 'Place Alpha' }).getByRole('button', { name: 'A', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Tier A' }).getByRole('button', { name: 'Alpha' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Tier S' }).getByRole('button', { name: 'Alpha' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Start empty' }).click();
  await expect(page.getByRole('region', { name: 'Not placed yet' }).getByRole('button')).toHaveCount(3);

  await page.getByRole('button', { name: 'Back to theirs' }).click();
  await expect(page.getByRole('region', { name: 'Tier S' }).getByRole('link')).toHaveCount(2); // theirs is untouched

  await page.getByRole('button', { name: 'Remix it' }).click();
  await page.getByRole('button', { name: 'Save my remix as image' }).click();
  const dialog = page.getByRole('dialog', { name: 'Save as image' });
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Save image' }).click()]);
  expect(download.suggestedFilename()).toBe('tier-list.png');
});

test('a link that is gone says so', async ({ page }) => {
  await page.route('**/api/share?id=*', (r) => r.fulfill({ status: 404, json: { error: 'not found' } }));
  await page.goto('/?share=abcdefghij12');
  await expect(page.getByRole('heading', { name: 'This list is not shared any more' })).toBeVisible();
});

test('compare with a friend: taste match, shared favourites and what to swap', async ({ page }) => {
  const mine = workspace(12, { pooled: 0 });
  const theirs = [
    ...Array.from({ length: 6 }, (_, i) => ({ id: String(i + 1), title: `Show ${i + 1}`, status: 'completed', score: ((i + 1) % 11) || 0 })),
    { id: '501', title: 'Their favourite', status: 'completed', score: 10 },
  ];
  await seed(page, mine);
  await page.route('**/api/mal?**', (r) => r.fulfill({ json: { items: theirs, next: null } }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Account' }).first().click();
  await page.getByRole('menuitem', { name: 'Profile' }).or(page.getByRole('button', { name: 'Profile' })).first().click();
  await page.getByLabel("Friend's MyAnimeList username").fill('sam_1');
  await page.locator('#p-compare').getByRole('button', { name: 'Compare' }).click();
  const result = page.getByLabel('You and sam_1');
  await expect(result).toContainText('%');
  await expect(result).toContainText('sam_1 loved, you have not seen');
  await expect(result.getByRole('button', { name: /Their favourite/ })).toBeVisible();
});
