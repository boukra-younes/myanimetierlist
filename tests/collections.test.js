import { describe, expect, it } from 'vitest';
import { MAX_IN_LIST, MAX_LISTS, addToList, createList, deleteList, listsOf, readCollections, removeFromList, renameList } from '../src/lib/collections.js';

describe('custom lists', () => {
  it('creates lists with unique, trimmed names and stops at the limit', () => {
    let lists = createList([], '  Comfort   anime ');
    expect(lists.map((l) => l.name)).toEqual(['Comfort anime']);
    expect(createList(lists, 'comfort ANIME')).toBe(lists);
    expect(createList(lists, '   ')).toBe(lists);
    for (let i = 0; i < MAX_LISTS + 3; i++) lists = createList(lists, `List ${i}`);
    expect(lists).toHaveLength(MAX_LISTS);
  });

  it('adds, removes and finds shows without doubles', () => {
    let lists = createList(createList([], 'A'), 'B');
    const [a, b] = lists.map((l) => l.id);
    lists = addToList(lists, a, ['1', '2', '2', 'x']);
    lists = addToList(lists, b, ['2']);
    expect(lists[0].ids).toEqual(['1', '2']);
    expect(listsOf(lists, 2).map((l) => l.name)).toEqual(['A', 'B']);
    lists = removeFromList(lists, a, ['1']);
    expect(lists[0].ids).toEqual(['2']);
    expect(deleteList(lists, a).map((l) => l.name)).toEqual(['B']);
  });

  it('renames, but not onto another list name', () => {
    const lists = createList(createList([], 'A'), 'B');
    expect(renameList(lists, lists[0].id, 'B')).toBe(lists);
    expect(renameList(lists, lists[0].id, 'C')[0].name).toBe('C');
  });

  it('caps one list', () => {
    let lists = createList([], 'Big');
    lists = addToList(lists, lists[0].id, Array.from({ length: MAX_IN_LIST + 50 }, (_, i) => String(i + 1)));
    expect(lists[0].ids).toHaveLength(MAX_IN_LIST);
  });

  it('reads stored text defensively', () => {
    expect(readCollections('not json')).toEqual([]);
    expect(readCollections('{}')).toEqual([]);
    const text = JSON.stringify([{ id: 'ab1', name: 'Ok', ids: ['5', 'x', '5', 7] }, { id: 'BAD ID', name: 'No', ids: [] }, { id: 'ab1', name: 'Dup', ids: [] }, { id: 'c2', name: '', ids: [] }]);
    expect(readCollections(text)).toEqual([{ id: 'ab1', name: 'Ok', ids: ['5', '7'] }]);
  });
});
