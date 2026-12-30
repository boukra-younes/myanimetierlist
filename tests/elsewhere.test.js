import { describe, expect, it } from 'vitest';
import { callings, candidates, elsewhere, strangers } from '../server/elsewhere.js';
import { nameKey } from '../shared/nameKey.js';

/** A show as arrange takes it. */
const show = (id, title, n, year, more = {}) => ({ id, title, altTitles: [], format: 'TV', year, n, open: false, hint: null, part: true, near: new Set(), ...more });
/** IMDb's series: [id, names, year, until, { season: episodes }, { linked: [[MAL id, season]] }]. */
function world(...series) {
  const asked = [];
  const rows = (imdb, sizes) => Object.entries(sizes).flatMap(([s, n]) => Array.from({ length: n }, (_, i) => ({ parent: imdb, season: Number(s), episode: i + 1, imdb: `${imdb}:${s}x${i + 1}`, title: null, rating: 8, votes: 100 })));
  const list = series.map(([imdb, names, year, until, sizes, more]) => ({ imdb, year, until, keys: names.map(nameKey), rows: rows(imdb, sizes), linked: more?.linked ?? [] }));
  return {
    asked,
    get: async (path) => {
      asked.push(decodeURIComponent(path));
      const keys = /keys=ov\.\{([^}]*)\}/.exec(path)?.[1].split(',').map(decodeURIComponent);
      if (keys) return list.filter((s) => s.keys.some((k) => keys.includes(k))).map(({ imdb, year, until, keys: k }) => ({ imdb, year, until, keys: k }));
      const ids = /imdb=in\.\(([^)]*)\)/.exec(path)[1].split(',');
      return list.filter((s) => ids.includes(s.imdb)).flatMap((s) => s.linked.map(([mal_id, season]) => ({ mal_id, imdb: s.imdb, season })));
    },
    readRows: async (imdb) => list.find((s) => s.imdb === imdb).rows,
  };
}
const span = (rows) => { const r = rows.filter(Boolean); return `${r[0].imdb}-${r.at(-1).imdb.split(':')[1]}`; };
const look = async (shows, where, more) => Object.fromEntries([...await elsewhere(shows, { ...where, ...more })].map(([id, f]) => [id, span(f.rows)]));

describe('seasons that are a series of their own on IMDb', () => {
  it('knows them by their names, and by what those begin with, down to the series itself', () => {
    const names = callings(show(1, 'BLEACH: Thousand-Year Blood War - The Conflict', 14, 2024, { altTitles: ['Bleach: Sennen Kessen-hen - Soukoku-tan'] }), ['Bleach']);
    expect(names.slice(0, 2)).toEqual([{ key: nameKey('Bleach Thousand Year Blood War Conflict'), whole: true }, { key: nameKey('Bleach Sennen Kessen hen Sokoku tan'), whole: true }]);
    expect(names).toContainEqual({ key: nameKey('Bleach: Thousand-Year Blood War'), whole: false });
    expect(names).toContainEqual({ key: nameKey('Bleach: Sennen Kessen-hen'), whole: false });
    expect(names.map((n) => n.key)).not.toContain('bleach');
    // A short beginning says nothing.
    expect(callings(show(1, 'Air in Summer', 2, 2005)).map((n) => n.key)).toEqual([nameKey('Air in Summer')]);
  });

  it('lays all the seasons of one into it (Bleach: Thousand-Year Blood War)', async () => {
    const name = 'BLEACH: Thousand-Year Blood War';
    const where = world(['tt1', ['Bleach'], 2004, 2012, { 1: 366 }], ['tt2', ['Bleach: Thousand-Year Blood War', 'Bleach: Sennen Kessen-hen'], 2022, null, { 1: 13, 2: 13, 3: 14, 4: 3 }]);
    expect(await look([
      show(60636, `${name} - The Calamity`, 3, 2026, { open: true }), show(41467, name, 13, 2022), show(53998, `${name} - The Separation`, 13, 2023), show(56784, `${name} - The Conflict`, 14, 2024),
    ], where, { except: 'tt1', bases: ['Bleach'] })).toEqual({ 41467: 'tt2:1x1-1x13', 53998: 'tt2:2x1-2x13', 56784: 'tt2:3x1-3x14', 60636: 'tt2:4x1-4x3' });
  });

  it('finds each its own (Tokyo Ghoul)', async () => {
    const where = world(['tt1', ['Tokyo Ghoul'], 2014, null, { 1: 12 }], ['tt2', ['Tokyo Ghoul √A'], 2015, 2015, { 1: 12 }], ['tt3', ['Tokyo Ghoul:re'], 2018, 2018, { 1: 24 }]);
    expect(await look([show(27899, 'Tokyo Ghoul √A', 12, 2015), show(36511, 'Tokyo Ghoul:re', 12, 2018), show(37799, 'Tokyo Ghoul:re 2', 12, 2018)], where, { except: 'tt1', bases: ['Tokyo Ghoul'] }))
      .toEqual({ 27899: 'tt2:1x1-1x12', 36511: 'tt3:1x1-1x12', 37799: 'tt3:1x13-1x24' });
  });

  it('tells series with one name apart by their years (Captain Tsubasa)', async () => {
    const where = world(['tt1', ['Captain Tsubasa'], 1983, 1986, { 1: 128 }], ['tt2', ['Captain Tsubasa'], 2001, 2002, { 1: 52 }], ['tt3', ['Captain Tsubasa'], 2018, 2024, { 1: 52, 2: 39 }]);
    expect(await look([show(1614, 'Captain Tsubasa (2001)', 52, 2001)], where, { except: 'tt1', bases: ['Captain Tsubasa'] })).toEqual({ 1614: 'tt2:1x1-1x52' });
    expect(await look([show(1, 'Captain Tsubasa', 52, 2010)], where, { except: 'tt1', bases: ['Captain Tsubasa'] })).toEqual({});
    expect(await look([show(1, 'Captain Tsubasa', 52, null)], where, { except: 'tt1', bases: ['Captain Tsubasa'] })).toEqual({});
  });

  it('leaves the episodes of shows that are linked there (The Prince of Tennis)', async () => {
    const name = 'The Prince of Tennis II: U-17 World Cup';
    const at = (linked) => world(['tt2', [name], 2022, null, { 1: 13 }, { linked }]);
    expect(await look([show(50099, name, 13, 2022)], at([[62534, 5]]))).toEqual({ 50099: 'tt2:1x1-1x13' });
    expect(await look([show(50099, name, 13, 2022)], at([[62534, 1]]))).toEqual({});
    expect(await look([show(50099, name, 13, 2022)], at([[62534, null]]))).toEqual({});
  });

  it('goes on to the next of the same name when one has hardly any episodes', async () => {
    const where = world(['tt2', ['Nisemonogatari'], 2012, null, { 1: 2 }], ['tt3', ['Nisemonogatari'], 2012, 2012, { 1: 11 }]);
    expect(await look([show(11597, 'Nisemonogatari', 11, 2012)], where)).toEqual({ 11597: 'tt3:1x1-1x11' });
  });

  it('prefers a full name to the beginning of one, and can be told to take nothing else', () => {
    const found = [{ imdb: 'tt1', year: 2018, until: null, keys: ['gundambuilddivers'] }, { imdb: 'tt2', year: 2019, until: null, keys: ['gundambuilddiversrerise'] }];
    const s = show(1, 'Gundam Build Divers Re:RISE', 13, 2019);
    expect(candidates(s, callings(s), found)).toEqual(['tt2', 'tt1']);
    expect(candidates(s, callings(s).filter((n) => n.whole), found)).toEqual(['tt2']);
  });

  it('finds the other half of a show IMDb has as two series of one name (Ranma)', async () => {
    const where = world(['tt1', ['Ranma'], 1989, 1992, { 1: 143 }], ['tt2', ['Ranma'], 1989, 1990, { 1: 18 }], ['tt3', ['Ranma'], 2024, null, { 1: 12 }]);
    const half = { gap: 18, kept: true, strict: true };
    expect(Object.fromEntries(await elsewhere([show(210, 'Ranma', 161, 1989, half)], { ...where, except: 'tt1' }))).toMatchObject({ 210: { imdb: 'tt2', fills: true } });
    // Only the ones that are missing: it has the others where it is.
    expect(await look([show(210, 'Ranma', 161, 1989, { ...half, gap: 17 })], where, { except: 'tt1' })).toEqual({});
  });

  it('takes a special for a series of its own, never for some episodes of another (Index-tan, Bleach)', async () => {
    const special = (id, title, n, year, names) => show(id, title, n, year, { format: 'SPECIAL', side: true, altTitles: names });
    const shorts = world(['tt2', ['Index-tan'], 2009, null, { 1: 7 }]);
    const all = [special(5955, 'A Certain Magical Index Specials', 2, 2009, ['Index-tan']), special(10249, 'A Certain Magical Index II Specials', 2, 2011, ['Index-tan II']), special(39094, 'A Certain Magical Index III Specials', 3, 2018, ['Index-tan III'])];
    expect(await look(all, shorts, { bases: ['A Certain Magical Index'] })).toEqual({ 5955: 'tt2:1x1-1x2', 10249: 'tt2:1x3-1x4', 39094: 'tt2:1x5-1x7' });
    expect(await look(all.slice(0, 1), shorts, { bases: ['A Certain Magical Index'] })).toEqual({});
    const war = world(['tt3', ['Thousand-Year Blood War'], 2022, null, { 1: 13, 2: 13 }]);
    expect(await look([special(56442, 'Bleach: Recap', 1, 2023, ['Thousand-Year Blood War'])], war)).toEqual({});
    // Beside the seasons there it gets what they leave.
    expect(await look([show(1, 'Thousand-Year Blood War', 13, 2022), show(2, 'Thousand-Year Blood War 2', 12, 2023), special(56442, 'Bleach: Recap', 1, 2023, ['Thousand-Year Blood War'])], war)).toMatchObject({ 1: 'tt3:1x1-1x13', 2: 'tt3:2x1-2x12' });
  });

  it('leaves the season of a show that goes by the same name and has its episodes already', async () => {
    const where = world(['tt2', ['Yo-kai Watch'], 2014, 2019, { 1: 40, 2: 40 }]);
    const later = show(2, 'Yo-kai Watch Forever', 40, 2018, { altTitles: ['Yo-kai Watch'] });
    expect(await look([later], where, { rivals: [show(1, 'Yo-kai Watch', 40, 2014)] })).toEqual({ 2: 'tt2:2x1-2x40' });
  });

  it('takes a film that was also shown in episodes as long as it is there (FLCL Progressive)', async () => {
    expect(await look([show(33019, 'FLCL Progressive', 1, 2018)], world(['tt2', ['FLCL Progressive'], 2018, 2018, { 1: 6 }]))).toEqual({ 33019: 'tt2:1x1-1x6' });
  });

  it('knows a show whose names have nothing in common with a series', () => {
    expect(strangers(['Hello, Anne: Before Green Gables', 'Konnichiwa Anne'], ['Ranma ½', 'Ranma Nibunnoichi'])).toBe(true);
    expect(strangers(['Tokyo Mew Mew New'], ['Tokyo Mew Mew'])).toBe(false);
    expect(strangers(['Kenpuu Denki Berserk', 'Sword-Wind Romance'], ['Berserk'])).toBe(false);
    expect(strangers([], ['Berserk'])).toBe(false); // nothing known of it
  });

  it('asks nothing more when no name is known', async () => {
    const where = world(['tt2', ['Something Else'], 2012, null, { 1: 12 }]);
    expect(await look([show(1, 'Unheard Of', 12, 2012)], where)).toEqual({});
    expect(where.asked).toHaveLength(1);
    expect(await look([show(1, '!!', 12, 2012)], where)).toEqual({});
    expect(where.asked).toHaveLength(1);
  });
});
