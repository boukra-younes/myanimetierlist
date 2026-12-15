import { describe, expect, it } from 'vitest';
import { cleanCard, loadCards } from '../src/lib/cards.js';

describe('cards in the browser', () => {
  it('keeps only well-formed values of a card', () => {
    expect(cleanCard({ id: '5', title: 'T', genres: ['A', 3, 'B'], duration: 24, episodes: -1, year: 'x', studio: 'S', anilistScore: 80, extra: 'no' }, '5'))
      .toEqual({ id: '5', title: 'T', genres: ['A', 'B'], duration: 24, studio: 'S', anilistScore: 80 });
    expect(cleanCard({ id: '6', title: 'T' }, '5')).toBeNull(); // not the one asked for
    expect(cleanCard({ id: '5' }, '5')).toBeNull();
    expect(cleanCard(null, '5')).toBeNull();
  });
  it('asks in chunks of a hundred, ignores answers it did not ask for, and survives a failing server', async () => {
    const asked = [];
    const fetchImpl = async (url) => {
      const ids = new URL(url, 'http://x').searchParams.get('cards').split(',');
      asked.push(ids.length);
      if (ids.includes('201')) return new Response('', { status: 500 });
      return new Response(JSON.stringify({ c: Object.fromEntries([...ids, '999999'].map((id) => [id, { id, title: `T${id}`, duration: 24 }])) }));
    };
    const ids = Array.from({ length: 230 }, (_, i) => String(i + 1));
    const progress = [];
    const { cards, failed } = await loadCards(['x', ...ids, '1'], (d, t) => progress.push([d, t]), fetchImpl);
    expect(asked).toEqual([100, 100, 30]);
    expect(cards.size).toBe(200); // the failing chunk (201-230) is simply missing
    expect(cards.has('999999')).toBe(false);
    expect(failed).toBe(30);
    expect(progress.at(-1)).toEqual([230, 230]);
  });
});
