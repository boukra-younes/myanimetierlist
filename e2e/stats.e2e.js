import { emptyWorkspace, newList } from '../shared/schema.js';
import { expect, nav, overflow, seed, test } from './helpers.js';

const GENRES = [['Action', 'Drama'], ['Comedy'], ['Action', 'Fantasy'], ['Drama', 'Romance'], ['Comedy', 'Romance'], ['Fantasy']];
const STATUSES = ['completed', 'completed', 'completed', 'watching', 'plan_to_watch', 'dropped', 'on_hold'];
const DAY = 86400000;

/** 70 shows with scores, statuses, episodes and a few months of history. */
function world() {
  const list = newList('Mine');
  const now = Date.now();
  for (let n = 1; n <= 70; n++) {
    const id = String(n);
    const status = STATUSES[n % STATUSES.length];
    list.items[id] = {
      id, title: `Show ${n}`, status, score: status === 'plan_to_watch' ? 0 : 3 + (n % 8), genres: GENRES[n % GENRES.length], year: 1995 + (n % 30), format: n % 9 ? 'TV' : 'Movie',
      studio: `Studio ${n % 5}`, episodes: n % 9 ? 12 + (n % 3) * 12 : 1, progress: status === 'plan_to_watch' ? 0 : 5 + (n % 7), en: true, addedAt: now - (n % 60) * DAY * 2,
    };
    if (status !== 'plan_to_watch' && n % 3) list.tiers[n % list.tiers.length].items.push(id); else list.pool.push(id);
  }
  list.activity = [];
  for (let d = 0; d < 120; d += 1) if (d % 3 !== 1) list.activity.push({ t: now - d * DAY - 3600000 * (d % 9), k: d % 2 ? 'e' : 'r', id: String(1 + (d % 70)), ...(d % 2 ? { n: 2 + (d % 5) } : { to: list.tiers[0].id }) });
  return { ...emptyWorkspace(), lists: { [list.id]: list } };
}

const cards = (ids) => Object.fromEntries(ids.map((id) => {
  const n = Number(id);
  return [id, { id, title: `Show ${n}`, genres: GENRES[n % GENRES.length], year: 1995 + (n % 30), format: n % 9 ? 'TV' : 'Movie', studio: `Studio ${n % 5}`, episodes: n % 9 ? 12 + (n % 3) * 12 : 1, duration: n % 9 ? 24 : 100, anilistScore: 55 + (n * 7) % 40, alPopularity: 500 + n * 300 }];
}));

test.beforeEach(async ({ page }) => {
  await page.route('**/api/anime?cards=**', (r) => r.fulfill({ json: { c: cards(new URL(r.request().url()).searchParams.get('cards').split(',')), missing: [] } }));
});

test('statistics: watch time, taste and activity come from the cards and the history', async ({ page }) => {
  await seed(page, world());
  await page.goto('/');
  await nav(page, 'Statistics');
  await expect(page.getByRole('heading', { name: 'Statistics' })).toBeVisible();
  const tile = (label) => page.locator('.tiles li', { hasText: label }).first();
  await expect(tile('Watch time').locator('strong')).toHaveText(/\d+d \d+h|\d+h \d+m/); // filled in once the cards arrive
  await expect(tile('Finish rate').locator('strong')).toHaveText(/\d+%/);
  await expect(tile('Still to watch').locator('strong')).toHaveText(/\d/);

  // The breakdown regroups by what is asked, and a row opens the Library.
  await page.getByRole('group', { name: 'Group by' }).getByRole('button', { name: 'Studios' }).click();
  await page.getByRole('group', { name: 'Measure' }).getByRole('button', { name: 'Watch time' }).click();
  await expect(page.getByRole('list', { name: 'Studios by watch time' }).getByRole('button').first()).toContainText(/\d+h|\d+d/);
  await page.getByRole('group', { name: 'Measure' }).getByRole('button', { name: 'Average score' }).click();
  await expect(page.getByRole('list', { name: 'Studios by average score' }).getByRole('button').first()).toContainText(/\d\.\d/);

  // Scope narrows everything, and drilling keeps the status.
  await page.getByRole('group', { name: 'Which shows' }).getByRole('button', { name: 'Dropped' }).click();
  await expect(tile('Shows').locator('strong')).not.toHaveText('70');

  await page.getByRole('group', { name: 'Section' }).getByRole('button', { name: 'Taste' }).click();
  await page.getByRole('group', { name: 'Which shows' }).getByRole('button', { name: 'Everything' }).click();
  await expect(page.getByRole('heading', { name: 'You and AniList' })).toBeVisible();
  await expect(page.getByRole('img', { name: /Your score against the AniList score/ })).toBeVisible();
  await expect(page.getByText(/agreement/)).toBeVisible();

  await page.getByRole('group', { name: 'Section' }).getByRole('button', { name: 'Time' }).click();
  await expect(page.getByRole('heading', { name: 'Where the time went' })).toBeVisible();
  await expect(page.getByRole('img', { name: /Completed .*d/ })).toBeVisible();

  await page.getByRole('group', { name: 'Section' }).getByRole('button', { name: 'Activity' }).click();
  await expect(page.getByRole('img', { name: 'Activity per day over the last year' })).toBeVisible();
  await expect(page.locator('.tiles li', { hasText: 'Longest streak' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Which shows' })).toHaveCount(0); // history is not narrowed by status
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test('statistics: drilling from a breakdown keeps the chosen status and opens the Library', async ({ page }) => {
  await seed(page, world());
  await page.goto('/');
  await nav(page, 'Statistics');
  await page.getByRole('group', { name: 'Which shows' }).getByRole('button', { name: 'Completed' }).click();
  await page.getByRole('list', { name: /Genres by shows/ }).getByRole('button').first().click();
  await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Completed/ }).first()).toBeVisible();
});

test('statistics: nothing breaks without the card database', async ({ page }) => {
  await page.route('**/api/anime?cards=**', (r) => r.fulfill({ status: 503, json: { error: 'down' } }));
  await seed(page, world());
  await page.goto('/');
  await nav(page, 'Statistics');
  await expect(page.getByText(/could not be loaded/)).toBeVisible();
  await expect(page.locator('.tiles li', { hasText: 'Shows' }).first()).toBeVisible();
  await page.getByRole('group', { name: 'Section' }).getByRole('button', { name: 'Time' }).click();
  await expect(page.getByText(/Needs the episode length/)).toBeVisible();
});

for (const width of [320, 390, 768, 1280]) {
  test(`statistics sections do not overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await seed(page, world());
    await page.goto('/');
    await nav(page, 'Statistics');
    for (const name of ['Overview', 'Taste', 'Time', 'Activity']) {
      await page.getByRole('group', { name: 'Section' }).getByRole('button', { name }).click();
      await page.waitForTimeout(300);
      expect(await overflow(page), name).toBeLessThanOrEqual(0);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${width}-${name}.png`, fullPage: true });
    }
  });
}

test('statistics: Plan to Watch on MyAnimeList is counted, though it is not put on the boards', async ({ page }) => {
  const items = [
    ...Array.from({ length: 5 }, (_, i) => ({ id: String(1000 + i), title: `Done ${i}`, status: 'completed', score: 8 })),
    ...Array.from({ length: 200 }, (_, i) => ({ id: String(2000 + i), title: `Later ${i}`, status: 'plan_to_watch', score: 0 })),
  ];
  await page.route('**/api/me', (r) => r.fulfill({ json: { id: 7, name: 'tester' } }));
  await page.route('**/api/tierlist', (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 404, json: {} }) : r.fulfill({ json: { rev: 1 } })));
  await page.route('**/api/mal?**', (r) => r.fulfill({ json: { items, next: null } }));
  await page.goto('/');
  await expect(page.getByText('5 anime')).toBeVisible(); // the boards keep only what was asked for
  await nav(page, 'Statistics');
  await expect(page.locator('.tiles li', { hasText: 'Shows' }).first()).toContainText('200 planned');
  await page.getByRole('group', { name: 'Which shows' }).getByRole('button', { name: 'Plan to Watch' }).click();
  await expect(page.locator('.tiles li', { hasText: 'Shows' }).first().locator('strong')).toHaveText('200');
});
