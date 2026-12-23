import { describe, expect, it } from 'vitest';
import { anime } from '../server/anime.js';
import { biggest, fileName, posters, widthOf } from '../src/lib/poster.js';

const AL = 'https://s4.anilist.co/file/anilistcdn/media/anime/cover';
const MAL = 'https://cdn.myanimelist.net/images/anime';

describe('posters', () => {
  it('asks for the largest version a site keeps', () => {
    expect(biggest(`${AL}/medium/bx1-abc.png`)).toBe(`${AL}/large/bx1-abc.png`);
    expect(biggest(`${MAL}/10/47347.jpg`)).toBe(`${MAL}/10/47347l.jpg`);
    expect(biggest(`${MAL}/10/47347l.jpg`)).toBe(`${MAL}/10/47347l.jpg`);
    expect(biggest('https://example.com/cover/medium/1.jpg')).toBe('https://example.com/cover/medium/1.jpg');
  });
  it('lists the same poster once, whatever size it was given in', () => {
    expect(posters([undefined, `${MAL}/10/1.jpg`, `${MAL}/10/1l.jpg`, `${MAL}/10/2.jpg`])).toEqual([`${MAL}/10/1l.jpg`, `${MAL}/10/2l.jpg`]);
  });
  it('names the file after the show', () => {
    expect(fileName('Steins;Gate 0', 1000, 'image/png')).toBe('steins-gate-0-1000px.png');
    expect(fileName('!!!', 225, 'image/jpeg')).toBe('poster-225px.jpg');
  });
  it('takes a width it can draw', () => {
    expect(['1200', '99', '2401', '', 'abc', '300.4'].map(widthOf)).toEqual([1200, null, null, null, null, 300]);
  });
});

describe('the pictures endpoint', () => {
  const ask = (query, answer) => anime(new Request(`https://x/api/anime?${query}`), { MAL_CLIENT_ID: 'c' }, async () => answer);
  it('gives every poster once, the main one first', async () => {
    const res = await ask('pictures=1', Response.json({ main_picture: { medium: 'm1', large: 'l1' }, pictures: [{ medium: 'm2', large: 'l2' }, { large: 'l1' }, { medium: 'm3' }] }));
    expect(await res.json()).toEqual({ pictures: ['l1', 'l2', 'm3'] });
  });
  it('refuses a bad id and passes on that a show does not exist', async () => {
    expect((await ask('pictures=x', null)).status).toBe(400);
    expect((await ask('pictures=9', new Response('', { status: 404 }))).status).toBe(404);
  });
});
