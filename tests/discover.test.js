import { describe, expect, it } from 'vitest';
import { mergeResults } from '../src/lib/searchRank.js';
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

describe('search ranking', () => {
  it('puts the exact name first, under any of its titles, and merges both sources', () => {
    const mal = [{ id: '2', title: 'Steins;Gate: The Movie', members: 900 }, { id: '1', title: 'Steins;Gate', members: 500 }];
    const other = [{ id: '1', title: 'Steins;Gate', altTitles: ['シュタインズ・ゲート'] }, { id: '3', title: 'K', alPopularity: 10 }];
    expect(mergeResults('steins gate', mal, other).map((s) => s.id)).toEqual(['1', '2', '3']);
    expect(mergeResults('k', [{ id: '4', title: 'K-On!', members: 9999 }], other)[0].id).toBe('3');
    expect(mergeResults('Shingeki no Kyojin', [{ id: '5', title: 'Attack on Titan', altTitles: ['Shingeki no Kyojin'] }])[0].id).toBe('5');
  });
});
