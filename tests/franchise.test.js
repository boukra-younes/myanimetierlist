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

describe('story specials', () => {
  it('counts a special that links two parts of the story, not one hanging off the end', async () => {
    const show = (id, format, year) => ({ id, title: id, format, year, airing: 'FINISHED' });
    const rel = (type, s) => ({ type, show: s });
    const semi = show('2', 'SPECIAL', 2021), last = show('3', 'MOVIE', 2022), extra = show('4', 'OVA', 2023);
    const table = {
      1: [rel('SEQUEL', semi)],
      2: [rel('PREQUEL', show('1', 'TV', 2018)), rel('SEQUEL', last)],
      3: [rel('PREQUEL', semi), rel('SEQUEL', extra)],
      4: [rel('PREQUEL', last)],
    };
    const found = await franchise('1', async (ids) => ids.map((id) => ({ id, relations: table[id] })));
    expect(found.main.map((s) => s.id)).toEqual(['2', '3']);
    expect(found.extras.map((c) => c.show.id)).toEqual(['4']);
  });
});

describe('stories that continue through an alternative version', () => {
  const show = (id, format = 'TV') => ({ id, title: id, format, year: 2000 + Number(id), airing: 'FINISHED' });
  const rel = (type, id, format) => ({ type, show: show(id, format) });
  // 1 -> OVA 2 (sequel), and 1 lists OVA 3 as an alternative version; 3 leads on to 4.
  const gate = {
    1: [rel('SEQUEL', '2', 'OVA'), rel('ALTERNATIVE', '3', 'OVA')],
    2: [rel('PREQUEL', '1')],
    3: [rel('ALTERNATIVE', '1'), rel('SEQUEL', '4')],
    4: [rel('PREQUEL', '3', 'OVA')],
  };
  const everything = (table) => async (ids) => Object.keys(table).map((id) => ({ id, relations: table[id] }));
  it('finds the show that follows the alternative version, whose OVAs stay choices', async () => {
    const found = await franchise('1', everything(gate));
    expect(found.main.map((s) => s.id)).toEqual(['4']);
    expect(found.extras.map((c) => c.show.id).sort()).toEqual(['2', '3']); // both OVAs stay choices
  });
  it('does not join a separate adaptation that has no story links of its own', async () => {
    const table = {
      1: [rel('SEQUEL', '2'), rel('ALTERNATIVE', '5')],
      2: [rel('PREQUEL', '1')],
      5: [rel('ALTERNATIVE', '1'), rel('SIDE_STORY', '6', 'OVA')],
    };
    const found = await franchise('1', everything(table));
    expect(found.main.map((s) => s.id)).toEqual(['2']);
    expect(found.extras.map((c) => c.show.id).sort()).toEqual(['5']);
  });
});

describe('alternative versions whose own links are not known yet', () => {
  it('asks for them before deciding, so a story carried on through one is not missed', async () => {
    const show = (id, format = 'TV') => ({ id, title: id, format, year: 2000 + Number(id), airing: 'FINISHED' });
    const rel = (type, id, format) => ({ type, show: show(id, format) });
    const table = {
      1: [rel('SEQUEL', '2', 'OVA'), rel('ALTERNATIVE', '3', 'OVA')],
      2: [rel('PREQUEL', '1')],
      3: [rel('ALTERNATIVE', '1'), rel('SEQUEL', '4')],
      4: [rel('PREQUEL', '3', 'OVA')],
    };
    const asked = [];
    // Like the database: answers only for the shows asked about, never for their neighbours.
    const found = await franchise('1', async (ids) => { asked.push(ids); return ids.map((id) => ({ id, relations: table[id] ?? [] })); });
    expect(found.main.map((s) => s.id)).toEqual(['4']);
    expect(asked.flat()).toContain('3');
  });
});
