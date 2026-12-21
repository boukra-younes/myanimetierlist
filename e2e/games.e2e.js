import { expect, nav, pool, seed, test, tier, workspace } from './helpers.js';

const open = async (page, game) => {
  await nav(page, 'Play');
  await page.getByRole('button', { name: new RegExp(`^${game}`) }).click();
};

test('play: the picker opens each game and goes back', async ({ page }) => {
  await seed(page, workspace(6));
  await page.goto('/');
  await nav(page, 'Play');
  for (const name of ['Tournament', 'Daily pick', 'Blind ranking', 'Higher or lower', 'You vs the crowd', 'Guess the anime', 'Episode duel', 'Anime Wrapped']) {
    await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await page.getByRole('button', { name: 'All games' }).click();
  }
});

test('daily pick: placing today’s show starts a streak', async ({ page }) => {
  await seed(page, workspace(6, { pooled: 3 }));
  await page.goto('/');
  await open(page, 'Daily pick');
  await expect(page.locator('main .g-score')).toContainText('3 left unranked');
  await page.getByRole('group', { name: 'Place it in' }).getByRole('button', { name: 'S', exact: true }).click();
  await expect(page.locator('main .g-score')).toContainText('1 day streak');
  await expect(page.getByText('Done for today.')).toBeVisible();
  await nav(page, 'Editor');
  await expect(pool(page).locator('.card')).toHaveCount(2);
  await expect(tier(page, 'S').locator('.card')).toHaveCount(1);
});

test('blind ranking: five shows placed once, then the match with the tiers', async ({ page }) => {
  await seed(page, workspace(8, { pooled: 0 }));
  await page.goto('/');
  await open(page, 'Blind ranking');
  await page.getByRole('combobox', { name: 'Shows' }).selectOption('5');
  await page.getByRole('button', { name: 'Start' }).click();
  for (let i = 1; i <= 5; i++) await page.getByRole('button', { name: `Place at ${i}`, exact: true }).click();
  await expect(page.getByRole('heading', { name: /% match with your tiers|All placed/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^1: Show/ })).toBeDisabled();
});

test('higher or lower: a right guess grows the streak, a wrong one ends it', async ({ page }) => {
  await seed(page, workspace(6));
  // Each show's MAL score follows its number, so the answer is known.
  await page.route('**/api/anime?**', (r) => r.fulfill({ json: { mean: 5 + Number(new URL(r.request().url()).searchParams.get('id')) / 10 } }));
  await page.goto('/');
  await open(page, 'Higher or lower');
  await page.getByRole('button', { name: 'Start' }).click();
  const titles = page.locator('.g-versus figcaption strong');
  const number = async (i) => Number((await titles.nth(i).textContent()).replace('Show ', ''));
  const right = (await number(1)) > (await number(0)) ? 'Higher' : 'Lower';
  await page.getByRole('button', { name: right }).click();
  await expect(page.locator('main .g-score')).toContainText('1 streak');
  await expect(page.getByRole('button', { name: 'Higher' })).toBeVisible();
  const wrong = (await number(1)) > (await number(0)) ? 'Lower' : 'Higher';
  await page.getByRole('button', { name: wrong }).click();
  await expect(page.getByRole('heading', { name: 'Streak over at 1' })).toBeVisible();
});

test('you vs the crowd: ten rounds, then the biggest disagreements', async ({ page }) => {
  await seed(page, workspace(12));
  await page.goto('/');
  await open(page, 'You vs the crowd');
  await page.getByRole('button', { name: 'Start' }).click();
  for (let i = 0; i < 10; i++) {
    await page.getByRole('button', { name: 'About the same' }).click();
    await page.getByRole('button', { name: /^(Next|See results)$/ }).click();
  }
  await expect(page.getByRole('heading', { name: /of 10 right/ })).toBeVisible();
  await expect(page.getByText('Biggest disagreements')).toBeVisible();
});

test('guess the anime: synopsis rounds score points', async ({ page }) => {
  await seed(page, workspace(5, { pooled: 0 }));
  await page.goto('/');
  await open(page, 'Guess the anime');
  await page.getByRole('button', { name: 'Synopsis' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  for (let i = 0; i < 5; i++) {
    await page.locator('.g-choices button').first().click();
    await page.getByRole('button', { name: /^(Next|See results)$/ }).click();
  }
  await expect(page.getByRole('heading', { name: /^\d+ points$/ })).toBeVisible();
});

test('episode duel: pick the episode MyAnimeList rated higher', async ({ page }) => {
  await seed(page, workspace(3, { pooled: 0 }));
  await page.route('**/api/episodes?**', (r) => r.fulfill({ json: { malId: Number(new URL(r.request().url()).searchParams.get('id')), entries: [Number(new URL(r.request().url()).searchParams.get('id'))], anilist: {} } }));
  await page.route('https://api.jikan.moe/**', (r) => r.fulfill({ json: r.request().url().includes('/episodes')
    ? { data: [{ mal_id: 1, title: 'Pilot', score: 3.55 }, { mal_id: 2, title: 'Twist', score: 4.7 }], pagination: { has_next_page: false } }
    : { data: { title: 'Show', score: 8.12 } } }));
  await page.goto('/');
  await open(page, 'Episode duel');
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('button', { name: 'Pick Season 1, episode 2' }).click();
  await expect(page.getByText('Right.')).toBeVisible();
  await expect(page.getByText('9.4/10 on MyAnimeList')).toBeVisible();
  await expect(page.getByText(/Episode scores from MyAnimeList episode polls/)).toBeVisible();
});

test('tournament: a themed, seeded knockout enters the hall of champions', async ({ page }) => {
  await seed(page, workspace(12, { pooled: 0 }));
  await page.goto('/');
  await open(page, 'Tournament');
  await page.getByRole('radio', { name: /Every show on its own/ }).check();
  await page.getByRole('combobox', { name: 'Decade theme' }).selectOption('2000s');
  await expect(page.getByText('9 shows match.')).toBeVisible();
  await page.getByRole('combobox', { name: 'Size' }).selectOption('4');
  await page.getByRole('combobox', { name: 'Seeding' }).selectOption('tiers');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('.cup-status')).toContainText('2000s · seeded by tiers');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft');
  await expect(page.getByText('Champion', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'New tournament' }).click();
  const hall = page.getByRole('region', { name: 'Hall of champions' });
  await expect(hall.getByRole('listitem')).toHaveCount(1);
  await expect(hall).toContainText('Knockout · 4 titles · 2000s');
});

test('tournament: movies and shows play in separate knockouts', async ({ page }) => {
  const ws = workspace(12, { pooled: 0 });
  const list = Object.values(ws.lists)[0];
  for (const id of Object.keys(list.items).slice(0, 4)) list.items[id].format = 'MOVIE';
  await seed(page, ws);
  await page.goto('/');
  await open(page, 'Tournament');
  await page.getByRole('radio', { name: /Every show on its own/ }).check();
  await expect(page.getByText('8 shows match.')).toBeVisible(); // movies sit out by default
  await page.getByRole('radio', { name: /^Movies/ }).check();
  await expect(page.getByText('4 shows match.')).toBeVisible();
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('.cup-status')).toContainText('Movies');
});
