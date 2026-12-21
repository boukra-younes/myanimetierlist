// Every page fits the window, whatever its width, with a mouse or a touch screen: no page wider than the window, and
// nothing that scrolls sideways except the For you shelves (which have arrows) and, on touch screens, strips to swipe.
import { emptyWorkspace, newList } from '../shared/schema.js';
import { expect, media, nav, seed, test } from './helpers.js';

const DAY = 86400000;
const LONG = ['That Time I Got Reincarnated as a Slime Season 3', 'Frieren: Beyond Journey’s End', 'Re:ZERO -Starting Life in Another World-', 'K-On!'];
const STATUSES = ['completed', 'completed', 'completed', 'watching', 'dropped', 'on_hold'];

function world() {
  const list = newList('Mine');
  const now = Date.now();
  for (let n = 1; n <= 60; n++) {
    const id = String(n);
    const status = STATUSES[n % STATUSES.length];
    list.items[id] = { id, title: `${LONG[n % 4]} ${n}`, status, score: 3 + (n % 8), genres: ['Action', 'Drama'], year: 1995 + (n % 30), format: 'TV',
      studio: `Studio ${n % 5}`, episodes: 24, progress: 5 + (n % 7), en: true, addedAt: now - (n % 60) * DAY * 2 };
    if (n % 3) list.tiers[n % list.tiers.length].items.push(id); else list.pool.push(id);
  }
  list.activity = [];
  for (let d = 0; d < 360; d += 2) list.activity.push({ t: now - d * DAY, k: 'e', id: String(1 + (d % 60)), n: 2 });
  const ws = { ...emptyWorkspace(), lists: { [list.id]: list } };
  for (let i = 1; i <= 6; i++) ws.watchlist[String(900 + i)] = { id: String(900 + i), title: `${LONG[i % 4]} saved ${i}`, format: 'TV', year: 2024, en: true, at: now };
  return ws;
}

async function setup(page) {
  await page.addInitScript(() => localStorage.setItem('atl:queue', '["901","902"]'));
  await seed(page, world());
  await page.route('**/api/anime?cards=**', (r) => r.fulfill({ json: { c: Object.fromEntries(new URL(r.request().url()).searchParams.get('cards').split(',').map((id) => [id, { id, title: `Show ${id}`, genres: ['Action'], year: 2010, format: 'TV', studio: 'Studio', episodes: 24, duration: 24, anilistScore: 70, alPopularity: 5000 }])), missing: [] } }));
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { query, variables } = r.request().postDataJSON();
    const show = (id, extra) => media(id, { title: { romaji: `${LONG[id % 4]} ${id}`, english: `${LONG[id % 4]} ${id}` }, ...extra });
    if (query.includes('Media(idMal')) return r.fulfill({ json: { data: { Media: show(variables.id) } } });
    if (query.includes('idMal_in')) return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: (variables.ids ?? []).map((id) => show(id, { recommendations: { nodes: Array.from({ length: 6 }, (_, k) => ({ mediaRecommendation: show(5000 + ((id * 7 + k) % 40)) })) } })) } } } });
    return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: Array.from({ length: 12 }, (_, k) => show(3000 + k)) } } } });
  });
}

const section = (p, name) => p.getByRole('group', { name: 'Section' }).getByRole('button', { name });
const STEPS = [
  ['Editor', async () => {}],
  ['Library', (p) => nav(p, 'Library')],
  ['Statistics', (p) => nav(p, 'Statistics')],
  ['Statistics: Taste', (p) => section(p, 'Taste').click()],
  ['Statistics: Time', (p) => section(p, 'Time').click()],
  ['Statistics: Activity', (p) => section(p, 'Activity').click()],
  ['For you', (p) => nav(p, 'For you')],
  ['Discover', (p) => nav(p, 'Discover')],
  ['Discover: Rankings', (p) => p.getByRole('button', { name: 'Rankings', exact: true }).click()],
  ['Seasonal', (p) => nav(p, 'Seasonal')],
  ['Play', (p) => nav(p, 'Play')],
  ['Tournament', (p) => p.getByRole('button', { name: /^Tournament/ }).click()],
];

function sideways(allowed) {
  const W = document.documentElement.clientWidth;
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  const scrollers = [...document.querySelectorAll('main *, nav *, dialog *')]
    .filter((e) => /(auto|scroll)/.test(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1 && shown(e) && !e.matches(allowed))
    .map((e) => `${e.tagName.toLowerCase()}.${String(e.className).split(' ').slice(0, 2).join('.')}`);
  return { page: document.documentElement.scrollWidth - W, scrollers };
}

for (const [kind, width] of [['mouse', 320], ['mouse', 600], ['mouse', 861], ['mouse', 1280], ['touch', 360], ['touch', 820]]) {
  test.describe(`${kind} at ${width}px`, () => {
    if (kind === 'touch') test.use({ hasTouch: true, isMobile: true });
    test('every page fits without sideways scrolling', async ({ page }) => {
      test.setTimeout(120000);
      await page.setViewportSize({ width, height: 820 });
      await setup(page);
      await page.goto('/');
      const allowed = kind === 'touch' ? '.shelf > ul, .watch-strip, .strip, .pool .zone, .tool-actions, .lib-controls, .status-tabs' : '.shelf > ul';
      for (const [name, step] of STEPS) {
        await step(page);
        await page.waitForTimeout(300);
        expect(await page.evaluate(sideways, allowed), name).toEqual({ page: 0, scrollers: [] });
      }
    });
  });
}

test('with a mouse, Currently watching shows one row until Show all, and For you shelves keep their arrows in a narrow window', async ({ page }) => {
  await page.setViewportSize({ width: 600, height: 820 });
  await setup(page);
  await page.goto('/');
  const watching = page.getByRole('region', { name: 'Currently watching' });
  await expect(watching).toBeVisible();
  const visible = () => watching.locator('.watch').evaluateAll((cs) => cs.filter((c) => c.offsetParent).length);
  expect(await visible()).toBe(2);
  await watching.getByRole('button', { name: /^Show all \d+/ }).click();
  expect(await visible()).toBeGreaterThan(2);
  await watching.getByRole('button', { name: 'Show fewer' }).click();
  expect(await visible()).toBe(2);
  await nav(page, 'For you');
  await expect(page.getByRole('button', { name: /^Scroll .* forward$/ }).first()).toBeVisible();
});
