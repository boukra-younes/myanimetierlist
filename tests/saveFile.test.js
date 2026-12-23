import { expect, it } from 'vitest';
import { another } from '../src/lib/saveFile.js';

it('gives a second file of the same name its own name', () => {
  expect([another('poster-225px.jpg', 2), another('no-ending', 2)]).toEqual(['poster-225px-2.jpg', 'no-ending-2']);
});
