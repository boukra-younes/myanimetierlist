import { describe, expect, it } from 'vitest';
import { groupSeries, replay } from '../src/lib/bracket.js';

const run = (format, ids, pick) => {
  const log = [];
  let state = replay(format, ids, log);
  while (state.match) { log.push(pick(state.match, log.length)); state = replay(format, ids, log); }
  return { ...state, log };
};
const ids = (n) => Array.from({ length: n }, (_, i) => String(i + 1));

describe('elimination', () => {
  it('ends with one champion and every show placed once, for any size', () => {
    for (const format of ['knockout', 'double']) {
      for (let n = 2; n <= 20; n++) {
        for (const pick of [(m) => m.a, (m) => m.b, (m, i) => (i % 3 ? m.a : m.b)]) {
          const end = run(format, ids(n), pick);
          expect(end.champion).toBeTruthy();
          expect([...end.order].sort()).toEqual(ids(n).sort());
          const losses = {};
          for (const r of end.rounds) for (const m of r.matches) { const loser = m.winner === m.a ? m.b : m.a; losses[loser] = (losses[loser] ?? 0) + 1; }
          for (const id of ids(n).filter((x) => x !== end.champion)) expect(losses[id]).toBe(format === 'double' ? 2 : 1);
        }
      }
    }
  });
  it('knocks out in n - 1 matches and ranks the runner-up second', () => {
    const end = run('knockout', ids(8), (m) => m.a);
    expect(end.log).toHaveLength(7);
    expect(end.order.slice(0, 2)).toEqual(['1', '5']);
    expect(end.rounds.map((r) => r.name)).toEqual(['Quarter-finals', 'Semi-finals', 'Final']);
  });
  it('gathers a series through a season that is not in the list', () => {
    expect(groupSeries(['1', '3', '9'], [['1', '2'], ['3', '2']])).toEqual([['1', '3'], ['9']]);
  });
});
