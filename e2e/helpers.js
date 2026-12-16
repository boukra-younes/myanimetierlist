// The server functions and AniList are faked, so no test touches the network or a real account.
import { test as base, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { emptyWorkspace, newList } from '../shared/schema.js';

const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url)));
const CSP = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

export const media = (id, extra = {}) => ({
  type: 'ANIME', idMal: id, title: { romaji: `Show ${id}` }, synonyms: [], coverImage: null, format: 'TV', episodes: 12, status: 'FINISHED',
  season: 'FALL', seasonYear: 2025, genres: ['Action'], tags: [], averageScore: 80, popularity: 10000 - (id % 1000), studios: { nodes: [{ name: 'Studio' }] },
  description: 'Text', duration: 24, relations: { edges: [] }, recommendations: { nodes: [] }, ...extra,
});

/** A workspace with `count` shows spread over the tiers, some left unranked. */
export function workspace(count, { pooled = Math.floor(count / 5) } = {}) {
  const list = newList('Test list');
  for (let n = 1; n <= count; n++) {
    const id = String(n);
    list.items[id] = { id, title: `Show ${n}`, status: 'completed', score: n % 11, genres: ['Action'], year: 2000 + (n % 20), format: 'TV', studio: 'Studio', en: true, addedAt: Date.now() };
    if (n <= count - pooled) list.tiers[n % list.tiers.length].items.push(id);
    else list.pool.push(id);
  }
  return { ...emptyWorkspace(), lists: { [list.id]: list } };
}

export const seed = (page, ws, owner) => page.addInitScript(([key, value]) => {
  if (!localStorage.getItem(key)) localStorage.setItem(key, value);
}, [`mal-tierlist-workspace-v2${owner ? `:${owner}` : ''}`, JSON.stringify(ws)]);

export const test = base.extend({
  // Every test fails on an uncaught error or a Content-Security-Policy violation.
  problems: [async ({ page }, use) => {
    const problems = [];
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) problems.push(m.text()); });
    // Past the sign-in screen, unless a test asks for it with #welcome.
    await page.addInitScript(() => { if (location.hash !== '#welcome') localStorage.setItem('atl:guest', '1'); });
    await page.route('**/*', async (route) => {
      if (route.request().resourceType() !== 'document') return route.fallback();
      const response = await route.fetch();
      return route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': CSP } });
    });
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await page.route('**/api/**', (r) => r.fulfill({ status: 404, json: {} }));
    await page.route('**/api/me', (r) => r.fulfill({ status: 401, json: { error: 'not logged in' } }));
    await page.route('**/api/anime?**', (r) => r.fulfill({ json: { mean: 8.1, rank: 10, members: 1000 } }));
    await page.route('**/api/img?**', (r) => r.fulfill({ contentType: 'image/png', body: PIXEL }));
    await page.route('https://graphql.anilist.co/**', (r) => {
      const { query, variables } = r.request().postDataJSON();
      const year = variables.y ?? 2025;
      const shows = [1, 2, 3, 4, 5].map((n) => media(year * 10 + n, { title: { romaji: `${variables.s ?? 'Any'} ${year} #${n}` } }));
      if (query.includes('Media(idMal')) return r.fulfill({ json: { data: { Media: media(variables.id) } } });
      return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: query.includes('idMal_in') ? [] : shows } } } });
    });
    await use(problems);
    expect(problems).toEqual([]);
  }, { auto: true }],
});

// On a phone the last sections sit behind the More tab.
export const nav = async (page, name) => {
  const bar = page.getByRole('navigation');
  const tab = bar.getByRole('button', { name: new RegExp(`${name}$`) });
  const more = bar.getByRole('button', { name: 'More' });
  // Wait for whichever is on screen: right after loading, neither may be drawn yet.
  await tab.or(more).filter({ visible: true }).first().waitFor();
  if (await tab.isVisible()) return tab.click();
  await more.click();
  await page.getByRole('dialog', { name: 'More' }).getByRole('button', { name }).click();
};
export const tier = (page, name) => page.getByRole('group', { name: `Tier ${name}`, exact: true });
export const pool = (page) => page.getByRole('group', { name: 'Unranked', exact: true });
export const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
export { expect };
