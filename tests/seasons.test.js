import { describe, expect, it } from 'vitest';
import { allOf, partsNote, storyChain, wholeStory } from '../src/lib/seasons.js';

// Links go both ways, as they do in the database.
const BACK = { SEQUEL: 'PREQUEL', PREQUEL: 'SEQUEL', ALTERNATIVE: 'ALTERNATIVE', SUMMARY: 'PARENT' };
function world(formats, links) {
  const records = new Map(Object.entries(formats).map(([id, f]) => [id, { f, e: [] }]));
  for (const [a, type, b] of links) {
    records.get(a).e.push([type, b, formats[b]]);
    records.get(b).e.push([BACK[type], a, formats[a]]);
  }
  return records;
}
const cards = (all) => new Map(Object.entries(all).map(([id, [episodes, duration, airing = 'FINISHED']]) => [id, { id, title: `Show ${id}`, episodes, duration, airing, year: 2000 + Number(id) }]));

describe('all seasons together', () => {
  it('adds up a chain from any of its seasons', () => {
    const r = world({ 1: 'TV', 2: 'TV', 3: 'TV' }, [['1', 'SEQUEL', '2'], ['2', 'SEQUEL', '3']]);
    const c = cards({ 1: [12, 24], 2: [12, 24], 3: [10, 30] });
    for (const id of ['1', '2', '3']) expect(wholeStory(id, r, c)).toMatchObject({ minutes: 876, seasons: 3, films: 0, unknown: 0 });
    expect(allOf(wholeStory('1', r, c))).toBe('all 3 seasons');
    expect(allOf({ parts: [1, 2], films: 1 })).toBe('both parts');
    expect(partsNote(wholeStory('1', r, c))).toContain('Show 3: 5h');
  });
  it('says nothing for a show alone, or when a part of the story is not known yet', () => {
    const r = world({ 1: 'TV', 2: 'TV' }, [['1', 'SEQUEL', '2']]);
    const c = cards({ 1: [12, 24], 2: [12, 24] });
    expect(wholeStory('9', new Map([['9', { f: 'TV', e: [] }]]), c)).toBeNull();
    r.delete('2');
    expect(storyChain('1', r)).toEqual({ ids: ['1', '2'], missing: ['2'] });
    expect(wholeStory('1', r, c)).toBeNull();
  });
  it('counts a story film, but not one that a season tells again', () => {
    const r = world({ 1: 'TV', 2: 'MOVIE', 3: 'TV', 4: 'TV', 5: 'MOVIE' }, [['1', 'SEQUEL', '2'], ['2', 'SEQUEL', '4'], ['2', 'ALTERNATIVE', '3'], ['1', 'SEQUEL', '3'], ['3', 'SEQUEL', '4'], ['4', 'SEQUEL', '5']]);
    const c = cards({ 1: [10, 24], 2: [1, 117], 3: [7, 24], 4: [10, 24], 5: [1, 100] });
    const story = wholeStory('1', r, c);
    expect(story.parts.map((p) => p.id)).toEqual(['1', '3', '4', '5']);
    expect(allOf(story)).toBe('all 4 parts');
    expect(wholeStory('2', r, c).minutes).toBe(story.minutes); // the same total on the film's own page
  });
  it('counts long closing specials, not short extras, and nothing that is not out', () => {
    const r = world({ 1: 'TV', 2: 'SPECIAL', 3: 'OVA', 4: 'TV' }, [['1', 'SEQUEL', '2'], ['1', 'SEQUEL', '3'], ['2', 'SEQUEL', '4']]);
    const c = cards({ 1: [12, 24], 2: [2, 73], 3: [1, 25], 4: [12, 24, 'NOT_YET_RELEASED'] });
    expect(wholeStory('1', r, c)).toMatchObject({ minutes: 288 + 146, parts: [{ id: '1' }, { id: '2' }] });
    expect(wholeStory('3', r, c)).toBeNull(); // an extra has no "all seasons"
  });
  it('keeps remakes apart, and follows a special that bridges two series', () => {
    const remakes = world({ 1: 'TV', 2: 'MOVIE', 3: 'TV', 4: 'TV' }, [['1', 'SEQUEL', '2'], ['3', 'SEQUEL', '4'], ['1', 'ALTERNATIVE', '3']]);
    expect(storyChain('1', remakes).ids).toEqual(['1', '2']);
    const bridge = world({ 1: 'TV', 2: 'SPECIAL', 3: 'TV' }, [['1', 'SEQUEL', '2'], ['2', 'ALTERNATIVE', '3'], ['3', 'SEQUEL', '1']]);
    bridge.get('3').e = [['ALTERNATIVE', '2', 'SPECIAL'], ['SEQUEL', '1', 'TV']];
    bridge.get('1').e = [['SEQUEL', '2', 'SPECIAL']];
    expect(storyChain('1', bridge).ids).toContain('3');
  });
  it('says when the length of a part is not known', () => {
    const r = world({ 1: 'TV', 2: 'TV', 3: 'TV' }, [['1', 'SEQUEL', '2'], ['2', 'SEQUEL', '3']]);
    expect(wholeStory('1', r, cards({ 1: [12, 24], 2: [12, 24], 3: [undefined, 24, 'RELEASING'] }))).toMatchObject({ minutes: 576, unknown: 1 });
  });
});
