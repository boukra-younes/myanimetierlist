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

test('an episode taken back with −1 is taken back on AniList too, and stays that way after a reload', async ({ page }) => {
  let clock = 9000;
  await page.route('**/api/anime?id=**', (r) => r.fulfill({ json: { mean: 8.8, title: FINAL, episodes: 2 } }));
  const onMal = { status: 'watching', progress: 0, updated: clock };
  const onAni = new Map([[11, { status: 'CURRENT', progress: 0, updatedAt: 9 }]]);
  await page.route('**/api/me', (r) => r.fulfill({ json: { id: 7, name: 'tester', mal: { id: 7, name: 'tester' }, ani: { id: 55, name: 'aniTester' }, main: 'mal' } }));
  await page.route('**/api/tierlist', (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 404, json: {} }) : r.fulfill({ json: { rev: 1 } })));
  await page.route('**/api/mal?**', (r) => r.fulfill({ json: { next: null, items: [{ id: String(ID), title: FINAL, en: true, score: 0, episodes: 2, ...onMal }] } }));
  await page.route('**/api/mallist', (r) => {
    const { status, progress } = r.request().postDataJSON();
    clock += 5000;
    Object.assign(onMal, { ...(status && { status }), ...(progress !== undefined && { progress }), updated: clock });
    return r.fulfill({ json: { status: onMal.status, score: 0, progress: onMal.progress } });
  });
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { query } = r.request().postDataJSON();
    if (query.includes('MediaListCollection')) {
      const entries = [...onAni].map(([id, e]) => ({ id: id * 10, score: 0, ...e, media: { id, idMal: id === 11 ? ID : null, episodes: 1, title: { english: id === 11 ? SPECIAL : 'Special 2' } } }));
      return r.fulfill({ json: { data: { MediaListCollection: { hasNextChunk: false, lists: [{ isCustomList: false, entries }] } } } });
    }
    if (query.startsWith('mutation')) {
      clock += 5000;
      for (const [, id, args] of query.matchAll(/mediaId:(\d+),([^)]*)\)/g)) {
        const status = /status:(\w+)/.exec(args)?.[1];
        const progress = /progress:(\d+)/.exec(args)?.[1];
        onAni.set(Number(id), { ...onAni.get(Number(id)), ...(status && { status }), ...(progress && { progress: Number(progress) }), updatedAt: clock / 1000 });
      }
      return r.fulfill({ json: { data: { s0: { id: 1 } } } });
    }
    if (query.includes('mediaListEntry{status progress}')) return r.fulfill({ json: { data: { Page: { media: [11, 12].map((id) => ({ id, mediaListEntry: onAni.get(id) ?? null })) } } } });
    if (query.includes('Media(idMal')) return r.fulfill({ json: { data: { Media: media(ID) } } });
    return r.fulfill({ json: { data: { Page: { media: query.includes('relations{edges{relationType node{id idMal type episodes}}}') ? [linked] : [] } } } });
  });
  const ws = workspace(1);
  const list = Object.values(ws.lists)[0];
  Object.assign(list, { items: { [ID]: { id: String(ID), title: FINAL, en: true, status: 'watching', score: 0, progress: 0, episodes: 2 } }, pool: [String(ID)] });
  for (const t of list.tiers) t.items = [];
  await seed(page, ws, 7);
  await page.addInitScript(() => localStorage.setItem('atl:anilist-token', 'tok'.repeat(10)));
  await page.goto('/');
  const card = page.getByRole('region', { name: 'Currently watching' }).getByRole('article', { name: FINAL });
  await expect(card).toContainText('Episode 0 of 2');
  await page.waitForTimeout(1500);
  const ani = (id) => { const e = onAni.get(id); return e && `${e.status} ${e.progress}`; };

  await card.getByRole('button', { name: /^\+1 episode/ }).click();
  await expect.poll(() => [ani(11), ani(12)], { timeout: 15000 }).toEqual(['COMPLETED 1', 'CURRENT 0']);
  await card.getByRole('button', { name: `Details of ${FINAL}` }).click();
  await page.getByRole('article').getByRole('button', { name: 'Back one episode' }).click();
  await expect.poll(() => [ani(11), ani(12)], { timeout: 15000 }).toEqual(['CURRENT 0', 'PLANNING 0']);
  expect(onMal).toMatchObject({ status: 'watching', progress: 0 });

  await page.waitForTimeout(700);
  await page.getByRole('button', { name: 'Back', exact: true }).click(); // from the show's page to the tier list
  await expect(page.locator('main')).toHaveAttribute('data-view', 'editor');
  await page.reload();
  await expect(card).toContainText('Episode 0 of 2');
  await page.waitForTimeout(2500); // the sync has run
  await expect(card).toContainText('Episode 0 of 2');
  expect([ani(11), onMal.progress]).toEqual(['CURRENT 0', 0]);
});

test('an episode counted while the lists are still loading is not undone by them', async ({ page }) => {
  const show = { id: '300', title: 'Slow List', en: true, status: 'watching', score: 0, progress: 3, episodes: 12, updated: 1000 };
  await page.route('**/api/me', (r) => r.fulfill({ json: { id: 7, name: 'tester', mal: { id: 7, name: 'tester' }, ani: { id: 55, name: 'aniTester' }, main: 'mal' } }));
  await page.route('**/api/tierlist', (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 404, json: {} }) : r.fulfill({ json: { rev: 1 } })));
  await page.route('**/api/mal?**', (r) => r.fulfill({ json: { next: null, items: [show] } }));
  const malWrites = [];
  await page.route('**/api/mallist', (r) => { const b = r.request().postDataJSON(); malWrites.push(b); return r.fulfill({ json: { status: 'watching', score: 0, progress: b.progress } }); });
  const mutations = [];
  let release;
  const slow = new Promise((r) => { release = r; });
  await page.route('https://graphql.anilist.co/**', async (r) => {
    const { query } = r.request().postDataJSON();
    if (query.includes('MediaListCollection')) {
      await slow; // AniList takes its time, and answers with what it had
      return r.fulfill({ json: { data: { MediaListCollection: { hasNextChunk: false, lists: [{ isCustomList: false, entries: [
        { id: 900, status: 'CURRENT', score: 0, progress: 2, updatedAt: 9000, media: { id: 303, idMal: 300, episodes: 12, title: { english: 'Slow List' } } },
      ] }] } } } });
    }
    if (query.startsWith('mutation')) { mutations.push(query); return r.fulfill({ json: { data: { s0: { id: 1 } } } }); }
    return r.fulfill({ json: { data: { Media: media(300), Page: { media: [{ id: 303, idMal: 300, episodes: 12, relations: { edges: [] } }] } } } });
  });
  const ws = workspace(1);
  const list = Object.values(ws.lists)[0];
  Object.assign(list, { items: { 300: { ...show, updated: undefined } }, pool: ['300'] });
  for (const t of list.tiers) t.items = [];
  await seed(page, ws, 7);
  await page.addInitScript(() => localStorage.setItem('atl:anilist-token', 'tok'.repeat(10)));
  await page.goto('/');
  const card = page.getByRole('region', { name: 'Currently watching' }).getByRole('article', { name: 'Slow List' });
  await card.getByRole('button', { name: /^\+1 episode/ }).click();
  await expect(card).toContainText('Episode 4 of 12');
  await expect.poll(() => malWrites.length).toBe(1);
  release();
  await page.waitForTimeout(6000);
  await expect(card).toContainText('Episode 4 of 12');
  expect(malWrites).toEqual([{ id: '300', progress: 4, onlyIfMissing: false }]); // nothing older was written over it
  expect(mutations.join(' ')).toContain('mediaId:303');
  expect(mutations.join(' ')).not.toContain('progress:3');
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
