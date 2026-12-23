import { describe, expect, it } from 'vitest';
import { newList } from '../shared/schema.js';
import { optionalContent } from '../src/lib/binge.js';
import { isChapter, isLong } from '../src/lib/chapter.js';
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
    const next = new Map([...records, ['7', { f: 'TV', e: [['PREQUEL', '51535', 'SPECIAL']] }]]);
    expect(storyOf('7', next, {}, { 51535: {} })).toEqual({ before: ['51535'] });
  });
});
