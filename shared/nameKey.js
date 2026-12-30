// One spelling for the name of a series, so that IMDb's and MyAnimeList's can be compared as plain text. The daily copy of IMDb's
// data keeps its names this way (scripts/imdb-sync.mjs); looking for one means spelling it the same way first.

const NUMBERS = Object.fromEntries([['one', 'first', '1st'], ['two', 'second', '2nd', 'ii'], ['three', 'third', '3rd', 'iii'], ['four', 'fourth', '4th', 'iv'], ['five', 'fifth', '5th'],
  ['six', 'sixth', '6th', 'vi'], ['seven', 'seventh', '7th', 'vii'], ['eight', 'eighth', '8th', 'viii'], ['nine', 'ninth', '9th', 'ix'], ['ten', 'tenth', '10th']]
  .flatMap((words, i) => words.map((w) => [w, String(i + 1)])));
const FOREIGN = /(?!\p{Script=Latin})\p{L}/u; // letters of another script

/** The words of a name that tell it from another: numbers in one form, without "the", "season", "(TV)" and "(2001)". */
export function nameWords(title) {
  const t = (title ?? '').normalize('NFKC').toLowerCase().replace(/\((?:tv|\d{4})\)/g, ' ').replace(/×/g, ' x ').replace(/√/g, ' root ').replace(/&/g, ' and ').replace(/['’‘`´]/g, '');
  if (FOREIGN.test(t)) return t.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const words = t.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
  return words.filter((w, i) => w !== 'season' && !(i < words.length - 1 && (w === 'the' || w === 'a' || w === 'an')))
    // Romaji is written several ways: kougyou, kôgyô, kogyo; "wo" and "o".
    .map((w) => NUMBERS[w] ?? (w === 'wo' ? 'o' : w.replace(/ou/g, 'o').replace(/([aeiou])\1+/g, '$1')));
}

/** The name as one word: '' when there is nothing in it to compare. */
export const nameKey = (title) => nameWords(title).join('');
