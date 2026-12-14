import { describe, expect, it } from 'vitest';
import { emptyWorkspace, validateWorkspace } from '../shared/schema.js';
import { toShow } from '../src/lib/anilist.js';
import { initState, storeReducer } from '../src/lib/store.js';

describe('English titles', () => {
  it('prefers English and keeps the original searchable', () => {
    const show = toShow({ idMal: 1, title: { romaji: 'Shingeki no Kyojin', english: 'Attack on Titan' } });
    expect([show.title, show.altTitles]).toEqual(['Attack on Titan', ['Shingeki no Kyojin']]);
  });
  it('uses an English alternative name when there is no official one', () => {
    const show = toShow({ idMal: 2, title: { romaji: 'Haikyuu!!: VS Chiisana Kyojin' }, synonyms: ['HAIKYU!! La Guerre des Poubelles', 'Haikyuu!! VS The Little Giant'] });
    expect(show.title).toBe('Haikyuu!! VS The Little Giant');
  });
  it('renames saved shows once, and MAL without an English name does not undo it', () => {
    let state = initState(emptyWorkspace());
    const id = Object.keys(state.ws.lists)[0];
    state = storeReducer(state, { type: 'board', listId: id, action: { type: 'addItems', items: [{ id: '1', title: 'Kimi no Na wa.' }] } });
    state = storeReducer(state, { type: 'watch', id: '2', show: { title: 'Sousou no Frieren' } });
    state = storeReducer(state, { type: 'titles', byId: { 1: 'Your Name.', 2: '' } });
    expect(state.ws.lists[id].items['1']).toMatchObject({ title: 'Your Name.', altTitles: ['Kimi no Na wa.'], en: true });
    expect(state.ws.watchlist['2']).toMatchObject({ title: 'Sousou no Frieren', en: true });
    state = storeReducer(state, { type: 'malSync', items: [{ id: '1', title: 'Kimi no Na wa.', status: 'completed', score: 0 }], targets: {} });
    expect(state.ws.lists[id].items['1'].title).toBe('Your Name.');
    expect(() => validateWorkspace(state.ws)).not.toThrow();
  });
});
