import { describe, expect, it } from 'vitest';
import { anime } from '../server/anime.js';

const get = (query) => new Request(`https://x.test/api/anime?${query}`);
const env = { MAL_CLIENT_ID: 'k' };

describe('discover', () => {
  it('lists rankings and searches in English', async () => {
    let asked;
    const fake = async (url) => { asked = url; return Response.json({ data: [{ node: { id: 1, title: 'Shingeki', alternative_titles: { en: 'Attack on Titan' }, media_type: 'tv', genres: [{ name: 'Action' }] }, ranking: { rank: 4 } }], paging: { next: 'x' } }); };
    const body = await (await anime(get('ranking=all'), env, fake)).json();
    expect(body).toEqual({ shows: [{ id: '1', title: 'Attack on Titan', altTitles: ['Shingeki'], genres: ['Action'], format: 'TV', position: 4 }], next: 50 });
    expect(asked).toContain('/anime/ranking?ranking_type=all');
    await anime(get('q=frieren&offset=50'), env, fake);
    expect(asked).toContain('/anime?q=frieren');
  });
  it('refuses bad input', async () => {
    for (const q of ['ranking=nope', 'q=ab', 'ranking=all&offset=-1']) expect((await anime(get(q), env)).status).toBe(400);
    expect((await anime(get('ranking=all'), {})).status).toBe(503);
  });
});
