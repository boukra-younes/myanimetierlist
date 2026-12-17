import { describe, expect, it } from 'vitest';
import { compareLists, matchWords } from '../src/lib/compare.js';

const show = (id, score, status = 'completed') => ({ id: String(id), title: `Show ${id}`, status, score });

describe('compare two lists', () => {
  it('measures how closely shared scores agree, once there are enough of them', () => {
    const mine = [1, 2, 3, 4, 5].map((n) => show(n, 8));
    expect(compareLists(mine, [1, 2, 3, 4, 5].map((n) => show(n, 8))).match).toBe(100);
    expect(compareLists(mine, [1, 2, 3, 4, 5].map((n) => show(n, 5))).match).toBe(67);
    expect(compareLists(mine.slice(0, 3), mine.slice(0, 3)).match).toBeNull();
  });

  it('counts only shows both have watched, not saved ones or unscored ones', () => {
    const mine = [show(1, 9), show(2, 0), show(3, 7, 'plan_to_watch')];
    const theirs = [show(1, 6), show(2, 8), show(3, 9)];
    const r = compareLists(mine, theirs);
    expect(r.shared).toBe(2);
    expect(r.pairs).toBe(1);
    expect(r.apart.map((p) => p.item.id)).toEqual(['1']);
  });

  it('finds what each could show the other, and never what is already known', () => {
    const mine = [show(1, 9), show(2, 9), show(3, 4), show(4, 0, 'plan_to_watch')];
    const theirs = [show(2, 9), show(10, 10), show(11, 9), show(4, 9), show(12, 5), show(13, 9)];
    const r = compareLists(mine, theirs, new Set(['13']));
    expect(r.forMe.map((i) => i.id)).toEqual(['10', '11']); // 4 is saved on my list, 13 on my plan shelf
    expect(r.forThem.map((i) => i.id)).toEqual(['1']);
    expect(r.bothLove.map((p) => p.item.id)).toEqual(['2']);
  });

  it('puts the match into words', () => {
    expect(matchWords(null)).toBe('');
    expect(matchWords(90)).toBe('Very close taste');
    expect(matchWords(30)).toBe('Quite different tastes');
  });
});
