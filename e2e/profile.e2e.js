import { emptyWorkspace, newList } from '../shared/schema.js';
import { expect, nav, overflow, seed, test } from './helpers.js';

const GENRES = [['Action', 'Drama'], ['Comedy'], ['Action', 'Fantasy'], ['Drama', 'Romance'], ['Comedy', 'Romance'], ['Fantasy']];
const STATUSES = ['completed', 'completed', 'completed', 'watching', 'plan_to_watch', 'dropped', 'on_hold'];
const DAY = 86400000;

function world() {
  const list = newList('Mine');
  const now = Date.now();
  for (let n = 1; n <= 70; n++) {
    const id = String(n);
    const status = STATUSES[n % STATUSES.length];
    list.items[id] = {
      id, title: `Show ${n}`, status, score: status === 'plan_to_watch' ? 0 : 3 + (n % 8), genres: GENRES[n % GENRES.length], year: 1995 + (n % 30), format: n % 9 ? 'TV' : 'Movie',
      studio: `Studio ${n % 5}`, episodes: n % 9 ? 12 + (n % 3) * 12 : 1, progress: status === 'completed' ? (n % 9 ? 12 + (n % 3) * 12 : 1) : status === 'plan_to_watch' ? 0 : 5 + (n % 7), en: true, addedAt: now - (n % 60) * DAY * 2,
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

const openProfile = async (page) => {
  await page.getByRole('button', { name: 'Account' }).first().click();
  await page.getByRole('menuitem', { name: 'Profile' }).or(page.getByRole('button', { name: 'Profile' })).first().click();
};

test.beforeEach(async ({ page }) => {
  await page.route('**/api/anime?cards=**', (r) => r.fulfill({ json: { c: cards(new URL(r.request().url()).searchParams.get('cards').split(',')), missing: [] } }));
});

test('profile: level, numbers, anime type, achievements and loose ends', async ({ page }) => {
  await seed(page, world());
  await page.goto('/');
  await openProfile(page);
  await expect(page.getByText(/more shows to Veteran/)).toBeVisible(); // 60 shows on the list: 40 to go
  await expect(page.getByRole('list', { name: 'In numbers' })).toContainText(/60Shows(\d+d \d+h|\d+h \d+m)Watched/);
  const type = page.getByRole('region', { name: /Your anime type/ });
  await expect(type).toContainText(/The \w+/);
  await expect(type.getByRole('list', { name: 'Why' }).getByRole('listitem').first()).toBeVisible();
  await expect(type.getByRole('img', { name: /Your habits: .*Nostalgia \d+ of 100/ })).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent('download'), type.getByRole('button', { name: 'Save as picture' }).click()]);
  expect(file.suggestedFilename()).toBe('my-anime-type.png');
  const achievements = page.getByRole('region', { name: /Achievements/ });
  await expect(achievements).toContainText('Closest to earning');
  const few = await achievements.getByRole('progressbar').count();
  await achievements.getByRole('button', { name: /^Show all/ }).click();
  expect(await achievements.getByRole('progressbar').count()).toBeGreaterThan(few);
  await expect(achievements).toContainText('Hundred club');
  // What lives on another page is not here as well.
  for (const gone of ['Recent activity', 'Watching now', 'Your data', 'Play records']) await expect(page.getByRole('heading', { name: gone })).toHaveCount(0);
  await page.getByRole('region', { name: 'Loose ends' }).getByRole('button', { name: /unranked/ }).click();
  await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible();
});

test('profile: the top five is chosen in order, kept, and can follow the tiers again', async ({ page }) => {
  await seed(page, world());
  await page.goto('/');
  await openProfile(page);
  const top = page.getByRole('list', { name: 'Your top five' });
  await expect(top.getByRole('listitem')).toHaveCount(5); // the best of the tiers until something is chosen
  await page.getByRole('button', { name: 'Choose your own' }).click();
  const pick = page.getByRole('dialog', { name: 'Your top five' });
  for (const title of ['Show 8', 'Show 2']) {
    await pick.getByRole('searchbox').fill(title);
    await pick.getByRole('button', { name: title, exact: true }).click();
  }
  await pick.getByRole('button', { name: 'Save', exact: true }).click();
  const names = () => top.getByRole('button').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')));
  expect(await names()).toEqual(['Details of Show 8', 'Details of Show 2']);
  await page.waitForFunction(() => !history.state?.dialog); // the closed dialog has stepped back in the history
  await page.reload();
  await expect(top.getByRole('listitem')).toHaveCount(2);
  expect(await names()).toEqual(['Details of Show 8', 'Details of Show 2']);
  await page.getByRole('button', { name: 'Change them' }).click();
  await pick.getByRole('button', { name: 'Use my best automatically' }).click();
  await expect(top.getByRole('listitem')).toHaveCount(5);
});

test('moved from the profile: taste and activity in Statistics, records in Play, your data in Settings', async ({ page }) => {
  await seed(page, world());
  await page.addInitScript(() => localStorage.setItem('atl:blind-best', '85'));
  await page.goto('/');
  await nav(page, 'Play');
  await expect(page.getByRole('region', { name: 'Your records' })).toContainText('85%');
  await nav(page, 'Statistics');
  const tabs = page.getByRole('group', { name: 'Section' });
  await tabs.getByRole('button', { name: 'Activity' }).click();
  await expect(page.getByRole('region', { name: 'Recent activity' }).locator('.feed li').first()).toBeVisible();
  await expect(page.getByRole('img', { name: 'Activity per day over the last year' })).toBeVisible();
  await tabs.getByRole('button', { name: 'Taste' }).click();
  await page.locator('.facts li button').first().click(); // a taste fact opens the shows behind it
  await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible();
  await nav(page, 'Editor');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const settings = page.getByRole('article', { name: 'Settings' });
  await expect(settings.getByRole('heading', { name: 'Your data' })).toBeVisible();
  await expect(settings.getByText('Import JSON')).toBeVisible();
});

test('tier list: its numbers open under the toolbar, and a tier opens its shows', async ({ page }) => {
  await seed(page, world());
  await page.goto('/');
  await page.getByTitle('Numbers of this tier list').click();
  const numbers = page.getByRole('region', { name: 'Tier list numbers' });
  await expect(numbers.getByRole('list', { name: 'Shows per tier' })).toBeVisible();
  await expect(numbers).toContainText(/Mean score \d/);
  await page.getByTitle('Numbers of this tier list').click();
  await expect(numbers).toHaveCount(0);
  await page.getByTitle('Numbers of this tier list').click();
  await numbers.getByRole('list', { name: 'Shows per tier' }).getByRole('button').first().click();
  await expect(page.getByText(/\d+ of \d+ anime match/)).toBeVisible();
});

test('profile: goals are set, shown with a pace, and kept', async ({ page }) => {
  await seed(page, world());
  await page.goto('/');
  await openProfile(page);
  const goals = page.getByRole('region', { name: /Goals for/ });
  await goals.getByText(/Set goals for/).click();
  await goals.getByRole('spinbutton', { name: 'Shows to rank' }).fill('200');
  await goals.getByRole('spinbutton', { name: 'Episodes to watch' }).fill('500');
  await goals.getByRole('button', { name: 'Save goals' }).click();
  await expect(goals.locator('.goal')).toHaveCount(2);
  await expect(goals.locator('.goal').first()).toContainText(/of \d+/);
  await expect(goals).toContainText(/Behind pace|On pace|Ahead of pace|Reached/);
  await page.reload();
  await openProfile(page);
  await expect(page.getByRole('region', { name: /Goals for/ }).locator('.goal')).toHaveCount(2); // still there
  const goals2 = page.getByRole('region', { name: /Goals for/ });
  await goals2.getByText('Change my goals').click();
  await goals2.getByRole('spinbutton', { name: 'Shows to rank' }).fill('-4');
  await goals2.getByRole('button', { name: 'Save goals' }).click();
  await expect(goals2.getByRole('spinbutton', { name: 'Shows to rank' })).toHaveJSProperty('validity.valid', false); // the browser refuses a negative goal
  await expect(goals2.locator('.goal')).toHaveCount(2);
});

test('profile: works without the card database and with an empty list', async ({ page }) => {
  await page.route('**/api/anime?cards=**', (r) => r.fulfill({ status: 503, json: {} }));
  await seed(page, world());
  await page.goto('/');
  await openProfile(page);
  await expect(page.getByRole('list', { name: 'In numbers' })).toContainText('60Shows');
  await expect(page.getByRole('list', { name: 'Your top five' }).getByRole('listitem')).toHaveCount(5);
});

test('profile: an empty account shows what to do first', async ({ page }) => {
  await seed(page, { ...emptyWorkspace(), lists: { x: newList('Empty') } });
  await page.goto('/');
  await openProfile(page);
  await expect(page.getByText('Your list is empty')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your anime type' })).toHaveCount(0);
});

for (const width of [320, 390, 768, 1280]) {
  test(`profile does not overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await seed(page, world());
    await page.goto('/');
    await openProfile(page);
    await page.waitForTimeout(400);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/profile-${width}.png`, fullPage: true });
  });
}
