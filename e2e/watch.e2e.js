import { expect, media, seed, test, workspace } from './helpers.js';

test('new episodes: the watching shelf says how many came out since the last one watched', async ({ page }) => {
  const ws = workspace(6);
  const list = Object.values(ws.lists)[0];
  Object.assign(list.items['1'], { status: 'watching', progress: 3, episodes: 12 });
  Object.assign(list.items['2'], { status: 'watching', progress: 5, episodes: 12 });
  await seed(page, ws);
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { query } = r.request().postDataJSON();
    if (query.includes('nextAiringEpisode') && query.includes('idMal_in')) {
      const at = Math.floor(Date.now() / 1000) + 86400;
      return r.fulfill({ json: { data: { Page: { media: [{ idMal: 1, episodes: 12, nextAiringEpisode: { episode: 6, airingAt: at } }, { idMal: 2, episodes: 12, nextAiringEpisode: { episode: 6, airingAt: at } }] } } } });
    }
    return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: [] }, Media: null } } });
  });
  await page.goto('/');
  const shelf = page.getByRole('region', { name: 'Currently watching' });
  await expect(shelf.getByRole('article', { name: 'Show 1' })).toContainText('2 new episodes out');
  await expect(shelf.getByRole('article', { name: 'Show 2' })).not.toContainText('new episode'); // caught up
  await expect(shelf.getByRole('status')).toContainText('1 with new episodes');
});

test('where to watch: the streaming services AniList lists, https only, once each', async ({ page }) => {
  await seed(page, workspace(6));
  await page.route('https://graphql.anilist.co/**', (r) => {
    const { query, variables } = r.request().postDataJSON();
    if (query.includes('Media(idMal')) {
      return r.fulfill({ json: { data: { Media: media(variables.id, { externalLinks: [
        { site: 'Crunchyroll', url: 'https://www.crunchyroll.com/x', type: 'STREAMING' },
        { site: 'Crunchyroll', url: 'https://www.crunchyroll.com/dup', type: 'STREAMING' },
        { site: 'Netflix', url: 'http://insecure.test/n', type: 'STREAMING' },
        { site: 'Official Site', url: 'https://official.test', type: 'INFO' },
      ] }) } } });
    }
    return r.fulfill({ json: { data: { Page: { pageInfo: { hasNextPage: false }, media: [] } } } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: /^Show 1, / }).click();
  const where = page.getByRole('article', { name: 'Show 1' }).getByRole('region', { name: 'Where to watch' });
  await expect(where.getByRole('link')).toHaveCount(1);
  await expect(where.getByRole('link', { name: /Crunchyroll/ })).toHaveAttribute('href', 'https://www.crunchyroll.com/x');
});

test('where to watch: says so when no service is listed', async ({ page }) => {
  await seed(page, workspace(6));
  await page.goto('/');
  await page.getByRole('button', { name: /^Show 1, / }).click();
  await expect(page.getByRole('article', { name: 'Show 1' }).getByRole('region', { name: 'Where to watch' })).toContainText('No streaming service is listed');
});
