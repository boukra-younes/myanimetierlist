import { expect, it } from 'vitest';
import { restingIn } from '../src/lib/tierState.js';

const show = (id, status, score = 0) => ({ id, title: id, status, score });
const list = {
  items: Object.fromEntries([show('1', 'completed'), show('2', 'watching'), show('3', 'on_hold'), show('4', 'on_hold', 7), show('5', 'dropped'), show('6', 'dropped', 2), show('7', 'on_hold'), show('8', 'on_hold')].map((i) => [i.id, i])),
  tiers: [{ id: 't', items: ['7'] }], pool: ['1', '2', '3', '4', '5', '6', '8'],
};

it('Unranked leaves out what is on hold or dropped, unless it has a score or a tier', () => {
  expect([...restingIn(list)]).toEqual(['3', '5', '8']);
});
it('shows that count as one item come and go together', () => {
  expect([...restingIn({ ...list, same: [['1', '3'], ['5', '8']] })]).toEqual(['5', '8']);
  expect([...restingIn({ ...list, same: [['4', '3']] })]).toEqual(['5', '8']);
});
