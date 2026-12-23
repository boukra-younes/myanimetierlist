import { describe, expect, it } from 'vitest';
import { newList } from '../shared/schema.js';
import { optionalContent } from '../src/lib/binge.js';
import { isChapter, isLong, isRecap } from '../src/lib/chapter.js';
import { franchise } from '../src/lib/franchise.js';
import { buildSeries, seriesScore, unseenSequels } from '../src/lib/series.js';
import { storyOf } from '../src/lib/upnext.js';

// Attack on Titan: the Final Season (48583), The Final Chapters (51535, a special of 2 long episodes) and a short bonus OVA (9).
const FINAL = { id: '51535', title: 'The Final Chapters', format: 'SPECIAL', episodes: 2, duration: 73, year: 2023, airing: 'FINISHED' };
const BONUS = { id: '9', title: 'Bonus', format: 'OVA', episodes: 1, duration: 24, year: 2022, airing: 'FINISHED' };
const SEASON = { id: '48583', title: 'Final Season', format: 'TV', episodes: 12, duration: 24, year: 2022, airing: 'FINISHED' };
const records = new Map([
  ['48583', { f: 'TV', e: [['SEQUEL', '51535', 'SPECIAL'], ['SEQUEL', '9', 'OVA']] }],
  ['51535', { f: 'SPECIAL', e: [['PREQUEL', '48583', 'TV']], long: true }],
  ['9', { f: 'OVA', e: [['PREQUEL', '48583', 'TV']], long: false }],
]);

describe('specials that are main story', () => {
  it('tells a chapter from an extra', () => {
    expect(isLong(FINAL)).toBe(true);
    expect(isLong({ episodes: 6, duration: 26 })).toBe(true); // a run of episodes
    expect(isLong(BONUS)).toBe(false);
    expect(isLong(undefined)).toBe(false);
    expect(isChapter('SPECIAL', ['PREQUEL'], true)).toBe(true);
    expect(isChapter('SPECIAL', ['PREQUEL'], false)).toBe(false);
    expect(isChapter('OVA', ['PREQUEL', 'SEQUEL'], false)).toBe(true);
    expect(isChapter('SPECIAL', ['PARENT', 'SEQUEL'], true)).toBe(false); // One Piece's TV specials
    expect(isChapter('SPECIAL', ['SIDE_STORY'], true)).toBe(false);
  });
  it('counts in the series score', () => {
    const series = buildSeries(records, ['48583', '51535', '9']);
    expect([...series.canon].sort()).toEqual(['48583', '51535']);
    const score = { 48583: 8, 51535: 10, 9: 2 };
    expect(seriesScore(['48583', '51535', '9'], series, (id) => score[id])).toBe(9);
  });
  it('is a main part of the franchise, not a choice', async () => {
    const graph = { 48583: [{ type: 'SEQUEL', show: FINAL }, { type: 'SEQUEL', show: BONUS }], 51535: [{ type: 'PREQUEL', show: SEASON }], 9: [{ type: 'PREQUEL', show: SEASON }] };
    const found = await franchise('48583', async (ids) => ids.map((id) => ({ id, relations: graph[id] ?? [] })));
    expect(found.main.map((s) => s.id)).toEqual(['51535']);
    expect(found.extras.map((x) => x.show.id)).toEqual(['9']);
  });
  it('is not called optional, is told about as a sequel, and comes before what follows it', () => {
    expect(optionalContent([{ type: 'SEQUEL', show: FINAL }, { type: 'SEQUEL', show: BONUS }], () => true).items.map((i) => i.show.id)).toEqual(['9']);
    const list = newList('L');
    list.items['48583'] = { id: '48583', title: 'Final Season', status: 'completed' };
    expect(unseenSequels(list, records)).toEqual([{ from: '48583', to: '51535' }]);
    const next = new Map([...records, ['60007', { f: 'TV', e: [['PREQUEL', '51535', 'SPECIAL']] }]]);
    expect(storyOf('60007', next, {}, { 51535: {} })).toEqual({ before: ['51535'] });
  });
});

describe('recaps', () => {
  // AoT: two films retell season 1, the third retells season 2; Mugen Train became a season later; Heaven's Feel goes on from a series.
  const links = {
    S1: [['ALTERNATIVE', 'A1', 'MOVIE'], ['ALTERNATIVE', 'A2', 'MOVIE'], ['SEQUEL', 'S2', 'TV']],
    S2: [['SUMMARY', 'A3', 'MOVIE'], ['PREQUEL', 'S1', 'TV']],
    A1: [['ALTERNATIVE', 'S1', 'TV'], ['SEQUEL', 'A2', 'MOVIE']],
    A2: [['ALTERNATIVE', 'S1', 'TV'], ['PREQUEL', 'A1', 'MOVIE'], ['SEQUEL', 'A3', 'MOVIE']],
    A3: [['PARENT', 'S2', 'TV'], ['PREQUEL', 'A2', 'MOVIE']],
    Z: [['SEQUEL', 'H1', 'MOVIE']],
    MF: [['ALTERNATIVE', 'MT', 'TV'], ['PREQUEL', 'D1', 'TV']],
    H1: [['ALTERNATIVE', 'U', 'TV'], ['PREQUEL', 'Z', 'TV'], ['SEQUEL', 'H2', 'MOVIE']],
    H2: [['ALTERNATIVE', 'U', 'TV'], ['PREQUEL', 'H1', 'MOVIE']],
    LOOP: [['ALTERNATIVE', 'U', 'TV'], ['PREQUEL', 'LOOP', 'MOVIE']],
  };
  const years = { S1: 2013, S2: 2017, A1: 2014, A2: 2015, A3: 2018, MF: 2020, MT: 2021, U: 2014, H1: 2017, H2: 2019, LOOP: 2020 };
  const recap = (id, format = 'MOVIE') => isRecap(id, format, (x) => links[x], (x) => years[x]);
  it('knows a film that tells a season again from one that goes on', () => {
    expect(['A1', 'A2', 'A3', 'LOOP'].map((id) => recap(id))).toEqual([true, true, true, true]);
    expect(['MF', 'H1', 'H2', 'nowhere'].map((id) => recap(id))).toEqual([false, false, false, false]);
    expect(recap('S1', 'TV')).toBe(false); // a series never is
  });
  it('keeps them out of the score, the sequels to add and what has to come first', () => {
    const rec = new Map([
      ['1', { f: 'TV', e: [['SEQUEL', '2', 'MOVIE'], ['SEQUEL', '3', 'TV']] }],
      ['2', { f: 'MOVIE', e: [['PREQUEL', '1', 'TV'], ['SEQUEL', '3', 'TV']], recap: true }],
      ['3', { f: 'TV', e: [['PREQUEL', '1', 'TV'], ['PREQUEL', '2', 'MOVIE']] }],
    ]);
    const series = buildSeries(rec, ['1', '2', '3']);
    expect([...series.canon]).toEqual(['1', '3']);
    const list = newList('L');
    list.items['1'] = { id: '1', title: 'One', status: 'completed' };
    expect(unseenSequels(list, rec)).toEqual([{ from: '1', to: '3' }]);
    expect(storyOf('3', rec, {}, { 1: {}, 2: {} })).toEqual({ before: ['1'] });
  });
  it('lists them as recaps in the watch order', async () => {
    const show = (id, format, year) => ({ id, title: id, format, year, airing: 'FINISHED' });
    const all = { 1: show('1', 'TV', 2013), 2: show('2', 'MOVIE', 2015), 3: show('3', 'TV', 2017) };
    const graph = { 1: [['SUMMARY', '2'], ['SEQUEL', '3']], 2: [['PARENT', '1'], ['SEQUEL', '3']], 3: [['PREQUEL', '1'], ['PREQUEL', '2']] };
    const found = await franchise('1', async (ids) => ids.map((id) => ({ id, relations: graph[id].map(([type, x]) => ({ type, show: all[x] })) })));
    expect(found.main.map((s) => s.id)).toEqual(['3']);
    expect(found.extras).toEqual([{ show: all[2], kind: 'Recap', group: 'side' }]);
  });
});
