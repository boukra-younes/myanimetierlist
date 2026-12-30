import { describe, expect, it } from 'vitest';
import { NO_FILTERS } from '../src/lib/filters.js';
import { libraryQuery, readLibrary } from '../src/lib/libraryAddress.js';

describe('the Library in the address', () => {
  it('says nothing when nothing is searched or filtered', () => {
    expect(libraryQuery('', NO_FILTERS)).toBe('');
    expect(libraryQuery('  ', NO_FILTERS)).toBe('');
    expect(readLibrary('')).toBeNull();
    expect(readLibrary('?other=1')).toBeNull();
  });
  it('comes back as it was written', () => {
    const filters = { ...NO_FILTERS, status: 'completed', genre: 'Slice of Life', score: '=8' };
    const address = libraryQuery('K-On! & more', filters);
    expect(readLibrary(address)).toEqual({ query: 'K-On! & more', filters });
  });
  it('takes only the filters it knows', () => {
    expect(readLibrary('?genre=Action&nope=1')).toEqual({ query: '', filters: { ...NO_FILTERS, genre: 'Action' } });
  });
});
