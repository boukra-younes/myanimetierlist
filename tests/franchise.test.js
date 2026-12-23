import { describe, expect, it } from 'vitest';
import { franchise } from '../src/lib/franchise.js';
import { familyRows, readStory } from '../src/lib/family.js';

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
    expect(found.main.map((s) => s.id)).toEqual(['0', '2', '4']);
    expect(found.extras.map((c) => c.show.id).sort()).toEqual(['10', '11', '3']);
    expect(found.upcoming.map((s) => s.id)).toEqual(['5']);
  });

  it('asks only once when the first answer already covers the series', async () => {
    const asked = [];
    const found = await franchise('1', async (ids) => { asked.push(ids); return Object.keys(graph).map((id) => ({ id, relations: graph[id] })).concat({ id: '0', relations: [] }, { id: '5', relations: [] }); });
    expect(asked).toHaveLength(1);
    expect(found.main.map((s) => s.id)).toEqual(['0', '2', '4']);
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

describe('main story and what is optional', () => {
  const S = (id, format, year, more = {}) => ({ id, title: `T${id}`, format, year, airing: 'FINISHED', ...more });
  const world = (shows, links) => async (ids) => ids.map((id) => ({ id, relations: (links[id] ?? []).map(([type, to]) => ({ type, show: shows[to] })) }));
  const all = (list) => Object.fromEntries(list.map((s) => [s.id, s]));
  // Ghost in the Shell: 1 the film, 2 its sequel; 3 -> 4 another version; 5 -> 6 one more; a source calls 6 a prequel of 1.
  const shows = all([S('1', 'MOVIE', 1995), S('2', 'MOVIE', 2004), S('3', 'TV', 2002), S('4', 'TV', 2004), S('5', 'MOVIE', 2013), S('6', 'MOVIE', 2015), S('7', 'SPECIAL', 2003), S('8', 'MUSIC', 2003)]);
  const links = {
    1: [['SEQUEL', '2'], ['ALTERNATIVE', '3'], ['ALTERNATIVE', '5'], ['PREQUEL', '6'], ['SIDE_STORY', '7'], ['SIDE_STORY', '8']],
    2: [['PREQUEL', '1']], 3: [['SEQUEL', '4'], ['ALTERNATIVE', '1']], 4: [['PREQUEL', '3']], 5: [['SEQUEL', '6'], ['ALTERNATIVE', '1']], 6: [['PREQUEL', '5']],
  };
  const everything = async () => Object.keys(shows).map((id) => ({ id, relations: (links[id] ?? []).map(([type, to]) => ({ type, show: shows[to] })) }));

  it('keeps other versions, with their own sequels, out of the main story', async () => {
    const found = await franchise('1', everything);
    expect(found.main.map((s) => s.id)).toEqual(['2']);
    expect(found.extras.filter((x) => x.group === 'version').map((x) => x.show.id)).toEqual(['3', '4', '5', '6']); // by year
    expect(found.extras.filter((x) => x.group === 'side').map((x) => x.show.id)).toEqual(['7']); // no music video
    expect(found.before).toBe(0);
  });
  it('believes a prequel made later when that show agrees', async () => {
    const two = all([S('1', 'TV', 2020), S('2', 'MOVIE', 2021)]);
    const found = await franchise('1', world(two, { 1: [['PREQUEL', '2']], 2: [['SEQUEL', '1']] }));
    expect(found.main.map((s) => s.id)).toEqual(['2']);
  });
  it('counts the season, not the film it was made from, and says they tell the same', async () => {
    const train = all([S('1', 'TV', 2019), S('2', 'MOVIE', 2020), S('3', 'TV', 2021), S('4', 'TV', 2022)]);
    const found = await franchise('1', world(train, { 1: [['SEQUEL', '2'], ['SEQUEL', '3']], 2: [['PREQUEL', '1'], ['SEQUEL', '4'], ['ALTERNATIVE', '3']], 3: [['PREQUEL', '1'], ['SEQUEL', '4'], ['ALTERNATIVE', '2']], 4: [['PREQUEL', '2'], ['PREQUEL', '3']] }));
    expect(found.main.map((s) => s.id)).toEqual(['3', '4']);
    expect(found.extras).toEqual([expect.objectContaining({ show: train[2], group: 'version' })]);
    expect(found.twins.get('3')).toBe('2');
    const { story, optional } = familyRows(train[1], found, (id) => (id === '2' ? 'Completed' : ''));
    expect(story.map((r) => [r.show.id, r.state, r.tick])).toEqual([['1', 'this', false], ['3', '', false], ['4', '', true]]); // the film was watched
    expect(story[1].note).toBe('Same story as T2');
    expect(optional).toEqual([]);
  });
  it('gives a side story the main story of its series', async () => {
    const side = all([S('1', 'OVA', 2012), S('2', 'TV', 2010), S('3', 'TV', 2014)]);
    const found = await franchise('1', world(side, { 1: [['PARENT', '2']], 2: [['SIDE_STORY', '1'], ['SEQUEL', '3']], 3: [['PREQUEL', '2']] }));
    expect(found.main.map((s) => s.id)).toEqual(['2', '3']);
    expect(found.aside).toBe(true);
    expect(familyRows(side[1], found, () => '').story.map((r) => r.show.id)).toEqual(['2', '3']);
  });
  it('puts an announced side story with what is optional, and leaves out what was cancelled', async () => {
    const soon = all([S('1', 'TV', 2020), S('2', 'OVA', undefined, { airing: 'NOT_YET_RELEASED' }), S('3', 'TV', undefined, { airing: 'NOT_YET_RELEASED' }), S('4', 'MOVIE', 2022, { airing: 'CANCELLED' })]);
    const found = await franchise('1', world(soon, { 1: [['SIDE_STORY', '2'], ['SEQUEL', '3'], ['SEQUEL', '4']], 3: [['PREQUEL', '1']] }));
    expect([found.main, found.upcoming.map((s) => s.id), found.extras.map((x) => x.show.id)]).toEqual([[], ['3'], ['2']]);
  });
});

describe('the story in one answer from the server', () => {
  it('is read into levels, without what is malformed', () => {
    const card = (id) => ({ id, title: `T${id}` });
    expect(readStory('1', { g: { 1: { f: 'TV', e: [['SEQUEL', '2'], ['bad type', '2'], ['SEQUEL', '3']] }, x: { e: [] } }, c: { 2: card('2'), 3: card('9') }, missing: [] }))
      .toEqual({ levels: [{ id: '1', relations: [{ type: 'SEQUEL', show: card('2') }] }], partial: false });
    expect(() => readStory('1', { mean: 8 })).toThrow();
  });
});
