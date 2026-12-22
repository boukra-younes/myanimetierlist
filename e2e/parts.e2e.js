// "The Final Chapters" is one entry of 2 episodes on MyAnimeList, and two specials on AniList, only the first linked.
import { expect, media, seed, test, workspace } from './helpers.js';

const ID = 51535;
const FINAL = 'Attack on Titan: Final Season - The Final Chapters';
const SPECIAL = 'Attack on Titan Final Season THE FINAL CHAPTERS Special 1';
const linked = { id: 11, idMal: ID, episodes: 1, relations: { edges: [{ relationType: 'SEQUEL', node: { id: 12, idMal: null, type: 'ANIME', episodes: 1 } }] } };

test('a show AniList has in two parts is one show with 2 episodes, and both parts are kept up to date', async ({ page }) => {
  await page.route('**/api/me', (r) => r.fulfill({ json: { id: 7, name: 'tester', mal: { id: 7, name: 'tester' }, ani: { id: 55, name: 'aniTester' }, main: 'mal' } }));
  await page.route('**/api/tierlist', (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 404, json: {} }) : r.fulfill({ json: { rev: 1 } })));
  await page.route('**/api/mal?**', (r) => r.fulfill({ json: { next: null, items: [{ id: String(ID), title: FINAL, en: true, status: 'watching', score: 0, progress: 1, episodes: 2, updated: 9000 }] } }));
  const malWrites = [];
  await page.route('**/api/mallist', (r) => { const b = r.request().postDataJSON(); malWrites.push(b); return r.fulfill({ json: { status: b.status ?? 'watching', score: 0, progress: b.progress ?? 1 } }); });
  const mutations = [];
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { query } = r.request().postDataJSON();
    if (query.includes('MediaListCollection')) {
      return r.fulfill({ json: { data: { MediaListCollection: { hasNextChunk: false, lists: [{ isCustomList: false, entries: [
        { id: 900, status: 'COMPLETED', score: 0, progress: 1, updatedAt: 20, media: { id: 11, idMal: ID, episodes: 1, title: { english: SPECIAL } } },
      ] }] } } } });
    }
    if (query.startsWith('mutation')) { mutations.push(query); return r.fulfill({ json: { data: { s0: { id: 1 } } } }); }
    if (query.includes('Media(idMal')) return r.fulfill({ json: { data: { Media: media(ID) } } });
    return r.fulfill({ json: { data: { Page: { media: query.includes('relations{edges{relationType node{id idMal type episodes}}}') ? [linked] : [] } } } });
  });
  const ws = workspace(1);
  const list = Object.values(ws.lists)[0];
  Object.assign(list, { items: { [ID]: { id: String(ID), title: SPECIAL, en: true, status: 'watching', score: 0 } }, pool: [String(ID)] });
  for (const t of list.tiers) t.items = [];
  await seed(page, ws, 7);
  await page.addInitScript(() => localStorage.setItem('atl:anilist-token', 'tok'.repeat(10)));
  await page.goto('/');

  const card = page.getByRole('region', { name: 'Currently watching' }).getByRole('article', { name: FINAL });
  await expect(card).toContainText('Episode 1 of 2', { timeout: 15000 });
  await page.waitForTimeout(3000);
  expect(malWrites).toEqual([]); // the first special finished is not the show finished, nor the other way round

  await card.getByRole('button', { name: /^\+1 episode/ }).click();
  await expect.poll(() => malWrites.at(-1)?.progress).toBe(2);
  await expect.poll(() => mutations.join(' '), { timeout: 15000 }).toMatch(/mediaId:11,status:COMPLETED,progress:1.*mediaId:12,/);
});

test('a show just started under the name of its first part gets its own name and count', async ({ page }) => {
  await page.route('**/api/anime?cards=**', (r) => r.fulfill({ json: { c: { [ID]: { id: String(ID), title: FINAL, episodes: 2, duration: 73, genres: [] } }, missing: [] } }));
  const ws = workspace(1);
  const list = Object.values(ws.lists)[0];
  Object.assign(list, { items: { [ID]: { id: String(ID), title: SPECIAL, en: true, status: 'watching', score: 0 } }, pool: [String(ID)] });
  for (const t of list.tiers) t.items = [];
  await seed(page, ws);
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Currently watching' }).getByRole('article', { name: FINAL })).toContainText('Episode 0 of 2');
});
