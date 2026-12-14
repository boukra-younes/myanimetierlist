import { describe, expect, it } from 'vitest';
import { franchise } from '../src/lib/franchise.js';

const rel = (type, id, format = 'TV', airing = 'FINISHED') => ({ type, show: { id, format, airing } });
const graph = {
  1: [rel('SEQUEL', '2'), rel('SIDE_STORY', '10', 'OVA'), rel('PREQUEL', '0'), rel('CHARACTER', '99')],
  2: [rel('PREQUEL', '1'), rel('SEQUEL', '3', 'OVA')],
  3: [rel('SEQUEL', '4', 'MOVIE'), rel('SPIN_OFF', '11', 'TV')],
  4: [rel('SEQUEL', '5', 'TV', 'NOT_YET_RELEASED')],
};

describe('franchise', () => {
  it('follows sequels and prequels and leaves side material as a choice', async () => {
    const found = await franchise('1', async (ids) => ids.map((id) => ({ id, relations: graph[id] ?? [] })));
    expect(found.main.map((s) => s.id)).toEqual(['2', '0', '4']);
    expect(found.extras.map((c) => c.show.id).sort()).toEqual(['10', '11', '3']);
    expect(found.upcoming.map((s) => s.id)).toEqual(['5']);
  });

  it('asks only once when the first answer already covers the series', async () => {
    const asked = [];
    const found = await franchise('1', async (ids) => { asked.push(ids); return Object.keys(graph).map((id) => ({ id, relations: graph[id] })).concat({ id: '0', relations: [] }, { id: '5', relations: [] }); });
    expect(asked).toHaveLength(1);
    expect(found.main.map((s) => s.id)).toEqual(['2', '0', '4']);
  });
});
