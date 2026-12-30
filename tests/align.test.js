import { describe, expect, it } from 'vitest';
import { alike, align, looksExtra } from '../server/align.js';
import { beyond, label, numberIn, partIn } from '../server/labels.js';
import { arrange } from '../server/seasons.js';

/** IMDb's list: { season: how many episodes, or their names }. */
const imdb = (sizes, more = {}) => Object.entries(sizes).flatMap(([s, eps]) => Array.from({ length: eps.length ?? eps }, (_, i) => (
  { season: Number(s), episode: i + 1, imdb: `${s}x${i + 1}`, title: eps[i] ?? null, rating: 8, votes: 100, ...more[`${s}x${i + 1}`] })));
/** What MyAnimeList has: [id, title, episodes, season on the link list, year, …]. */
const entry = ([id, title, n, hint, year, more]) => ({ id, title, altTitles: [], format: 'TV', year, n, open: false, hint, part: hint !== 0, near: new Set(), ...more });
const span = (rows) => { const all = rows?.filter(Boolean); return all ? `${all[0].imdb}-${all.at(-1).imdb}` : 'not there'; };
/** "S3 P2 | name | 3x13-3x22" for every season, then the extras. */
const read = (series, entries, rows) => {
  const { seasons, extras } = arrange(entries.map(entry), rows, series);
  return [
    ...label(seasons, series).map((s) => [`${s.no ? `S${s.no}` : '-'}${s.part ? ` P${s.part}` : ''}`, [s.name, s.also].filter(Boolean).join(' / '), span(s.rows)].filter(Boolean).join(' | ')),
    ...extras.map((e) => `extra ${e.show?.id ?? '?'} ${span(e.rows)}`),
  ];
};

describe('seasons as MyAnimeList has them, with the episodes IMDb has for them', () => {
  it('keeps every season one season, and the parts of one together (Attack on Titan)', () => {
    expect(read('Attack on Titan', [
      [51535, 'Attack on Titan: Final Season - The Final Chapters', 2, 4, 2023, { format: 'SPECIAL' }], [38524, 'Attack on Titan Season 3 Part 2', 10, 3, 2019],
      [16498, 'Attack on Titan', 25, 1, 2013], [48583, 'Attack on Titan Final Season Part 2', 12, 4, 2022], [25777, 'Attack on Titan Season 2', 12, 2, 2017],
      [40028, 'Attack on Titan Final Season', 16, 4, 2021], [35760, 'Attack on Titan Season 3', 12, 3, 2018], [18397, 'Attack on Titan OVA', 3, 0, 2013, { format: 'OVA' }],
    ], imdb({ 1: 25, 2: 12, 3: 22, 4: 30 }))).toEqual([
      'S1 | 1x1-1x25', 'S2 | 2x1-2x12', 'S3 P1 | 3x1-3x12', 'S3 P2 | 3x13-3x22',
      'S4 P1 | Final Season | 4x1-4x16', 'S4 P2 | Final Season | 4x17-4x28', 'S4 P3 | Final Season / The Final Chapters | 4x29-4x30',
    ]);
  });

  it('separates two seasons IMDb has as one (Demon Slayer)', () => {
    const name = 'Demon Slayer: Kimetsu no Yaiba';
    expect(read(name, [
      [38000, name, 26, 1, 2019], [49926, `${name} Mugen Train Arc`, 7, 2, 2021], [47778, `${name} Entertainment District Arc`, 11, 3, 2022],
      [51019, `${name} Swordsmith Village Arc`, 11, 4, 2023], [55701, `${name} Hashira Training Arc`, 8, 5, 2024],
    ], imdb({ 1: 26, 2: 18, 3: 11, 4: 8 }))).toEqual([
      'S1 | 1x1-1x26', 'S2 | Mugen Train Arc | 2x1-2x7', 'S3 | Entertainment District Arc | 2x8-2x18', 'S4 | Swordsmith Village Arc | 3x1-3x11', 'S5 | Hashira Training Arc | 4x1-4x8',
    ]);
  });

  it('makes one season of the ones IMDb cuts it into (Fairy Tail, One Piece)', () => {
    expect(read('Fairy Tail', [[6702, 'Fairy Tail', 175, null, 2009], [35972, 'Fairy Tail Final Season', 51, null, 2018], [22043, 'Fairy Tail Series 2', 102, null, 2014]],
      imdb({ 1: 48, 2: 48, 3: 54, 4: 25, 5: 51, 6: 39, 7: 12, 8: 51 }))).toEqual(['S1 | 1x1-4x25', 'S2 | 5x1-7x12', 'S3 | Final Season | 8x1-8x51']);
    expect(read('One Piece', [[21, 'One Piece', 140, null, 1999, { open: true }]], imdb({ 1: 61, 2: 16, 3: 15, 4: 48 }))).toEqual(['S1 | 1x1-4x48']);
  });

  it('puts two entries of one season on IMDb after each other, with their parts (Spy x Family)', () => {
    expect(read('Spy x Family', [
      [50265, 'SPY x FAMILY', 12, 1, 2022], [50602, 'SPY x FAMILY Cour 2', 13, 1, 2022], [53887, 'SPY x FAMILY Season 2', 12, 2, 2023], [59027, 'SPY x FAMILY Season 3', 13, 3, 2025],
    ], imdb({ 1: 25, 2: 12, 3: 13 }))).toEqual(['S1 P1 | 1x1-1x12', 'S1 P2 | 1x13-1x25', 'S2 | 2x1-2x12', 'S3 | 3x1-3x13']);
  });

  it('believes the title over a link list with the wrong season (Fate/Zero)', () => {
    expect(read('Fate/Zero', [[10087, 'Fate/Zero', 13, 1, 2011], [11741, 'Fate/Zero Season 2', 12, 1, 2012]], imdb({ 1: 13, 2: 12 }))).toEqual(['S1 | 1x1-1x13', 'S2 | 2x1-2x12']);
  });

  it('says when IMDb does not have a season with the others, instead of giving it their episodes (Gundam SEED)', () => {
    expect(read('Mobile Suit Gundam Seed', [[93, 'Mobile Suit Gundam Seed', 50, 1, 2002], [94, 'Mobile Suit Gundam Seed Destiny', 50, 1, 2004]], imdb({ 1: 50 })))
      .toEqual(['S1 | 1x1-1x50', 'S2 | Destiny | not there']);
  });

  it('keeps specials beside the seasons, not in them (KonoSuba)', () => {
    const name = "KonoSuba: God's Blessing on This Wonderful World!";
    const rows = imdb({ 1: 11, 2: 11, 3: 11 }, { '1x11': { title: 'The blessings of God in this wonderful choker!' }, '2x11': { title: "OVA: God's Blessings on This Wonderful Piece of Art!" } });
    expect(read(name, [
      [30831, name, 10, 1, 2016], [32937, `${name} 2`, 10, 2, 2017], [49458, `${name} 3`, 11, 3, 2024],
      [32380, `${name} - God's Blessing on This Wonderful Choker!`, 1, 0, 2016, { format: 'OVA', near: new Set([30831]) }],
      [34626, `${name} 2 - God's Blessing on This Wonderful Art!`, 1, 0, 2017, { format: 'OVA', near: new Set([32937]) }],
    ], rows)).toEqual(['S1 | 1x1-1x10', 'S2 | 2x1-2x10', 'S3 | 3x1-3x11', 'extra 32380 1x11-1x11', 'extra 34626 2x11-2x11']);
  });

  it('leaves out what has not aired yet, and shows an episode without a rating where IMDb misses one', () => {
    const rows = imdb({ 1: 12, 2: 5 }, { '2x5': { rating: null, votes: 0 } }).filter((r) => r.imdb !== '1x7');
    const { seasons } = arrange([[1, 'Show', 12, 1, 2024], [2, 'Show Season 2', 4, 2, 2026, { open: true }]].map(entry), rows, 'Show');
    expect(seasons.map((s) => s.rows.length)).toEqual([12, 4]);
    expect(seasons[0].rows.map((r) => r?.imdb ?? '-').slice(5, 8)).toEqual(['1x6', '-', '1x8']);
  });

  it('finds a season the link list misses among the related shows, and shows one that only IMDb has', () => {
    const list = [[40221, 'Tower of God', 13, 1, 2020], [52635, 'Tower of God Season 2', 13, 2, 2024]];
    const rows = imdb({ 1: 13, 2: 26 });
    expect(read('Tower of God', [...list, [59000, 'Tower of God Season 2 Part 2', 13, null, 2024, { part: false, near: new Set([52635]) }]], rows))
      .toEqual(['S1 | 1x1-1x13', 'S2 P1 | 2x1-2x13', 'S2 P2 | 2x14-2x26']);
    expect(read('Star Wars: Visions', [[49000, 'Star Wars: Visions', 9, 1, 2021]], imdb({ 1: 9, 2: 9 }))).toEqual(['S1 | 1x1-1x9', 'S2 | 2x1-2x9']);
  });

  it('goes by the episode names where the counts differ', () => {
    // One more episode on IMDb than on MyAnimeList: the names tell which one is not of the season.
    const names = ['Dawn', 'The Harbour', 'Lanterns', 'A Letter', 'Northwind', 'Homecoming'];
    const rows = imdb({ 1: [...names.slice(0, 3), 'Behind the Curtain', ...names.slice(3)] });
    const place = (list) => [...align([{ id: 1, n: 6, season: 1, names: list }], rows).places.get(1).values()].map((r) => r.title);
    expect(place(new Map(names.map((t, i) => [i + 1, t])))).toEqual(names);
    expect(place(null)).toEqual([...names.slice(0, 3), 'Behind the Curtain', 'A Letter', 'Northwind']);
  });

  it('puts the missing episodes of a season on air last', () => {
    const { places } = align([{ id: 1, n: 12, season: 1 }, { id: 2, n: 5, season: 2, open: true }], imdb({ 1: 12, 2: 3 }));
    expect([...places.get(2)].map(([n, r]) => [n, r?.imdb ?? null])).toEqual([[1, '2x1'], [2, '2x2'], [3, '2x3']]);
    // Nothing of it on IMDb yet.
    expect(align([{ id: 1, n: 12, season: 1 }, { id: 2, n: 1, season: 2, open: true }], imdb({ 1: 12 })).places.has(2)).toBe(false);
  });
});

describe('what a season is called', () => {
  it('reads numbers and parts from titles', () => {
    const bases = ['Overlord', 'Beyblade', 'Ghost in the Shell: SAC'];
    expect(['X Season 3', 'X 3rd Season', 'X S2', 'X Second Season', 'Overlord III', 'Overlord 4', 'Overlord', 'Beyblade V-Force', 'Ghost in the Shell: SAC_2045'].map((t) => numberIn(t, bases))).toEqual([3, 3, 2, 2, 3, 4, null, null, null]);
    expect(['X Part 2', 'X 2nd Cour', 'X Cour 3', 'X Second Half', 'X'].map(partIn)).toEqual([2, 2, 3, 2, null]);
    expect(beyond("Kaiju No. 8: Hoshina's Day Off", ['Kaiju No. 8'])).toBe("Hoshina's Day Off");
  });
  it('counts on where titles say nothing, keeps names, and calms capitals', () => {
    const rows = imdb({ 1: 12, 2: 11, 3: 12, 4: 12 });
    expect(read('Dr. Stone', [[1, 'Dr. STONE', 12, 1, 2019], [2, 'Dr. STONE: STONE WARS', 11, 2, 2021], [3, 'Dr. STONE NEW WORLD', 12, 3, 2023], [4, 'Dr. STONE TO THE TOP', 12, 4, 2025]], rows))
      .toEqual(['S1 | 1x1-1x12', 'S2 | Stone Wars | 2x1-2x11', 'S3 | New World | 3x1-3x12', 'S4 | To the Top | 4x1-4x12']);
  });
});

describe('episode names', () => {
  it('compares them however they are written', () => {
    expect(alike('Kyōjin no Hoshi', 'Kyoujin no hoshi')).toBe(1);
    expect(alike('The Fall of Shiganshina', 'That Day: The Fall of Shiganshina, Part 2')).toBeGreaterThan(0.4);
    expect(alike('Prologue', 'The Last Battle')).toBeLessThan(0.3);
  });
  it('knows a special by its name or its number', () => {
    expect([[0, 'x'], [13, 'OVA 2: Beach'], [14, 'Recap: The Story So Far'], [5, 'Special Training'], [5, null]].map(([episode, title]) => looksExtra({ season: 1, episode, title })))
      .toEqual([true, true, true, false, false]);
  });
});
