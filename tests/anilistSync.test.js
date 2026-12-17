import { describe, expect, it, vi } from 'vitest';
import { captureToken, fromAniEntry, fromFuzzy, saveArgs, TO_ANI } from '../src/lib/anilistSync.js';
import { applySync, planSync } from '../src/lib/listSync.js';

const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const e = (id, status, extra = {}) => ({ id: String(id), status, score: 0, progress: 0, updated: 1000, ...extra });

describe('anilist entries', () => {
  it('maps statuses, dates and arguments', () => {
    expect(TO_ANI.on_hold).toBe('PAUSED');
    expect(fromFuzzy({ year: 2021, month: 3, day: 9 })).toBe('2021-03-09');
    expect(fromFuzzy({ year: 2021, month: null, day: null })).toBe('2021');
    expect(fromFuzzy({ year: null })).toBeUndefined();
    expect(saveArgs(5, { status: 'watching', score: 8, progress: 3, started: '2020-01-02', finished: '2020-02' }))
      .toBe('mediaId:5,status:CURRENT,scoreRaw:80,progress:3,startedAt:{year:2020,month:1,day:2},completedAt:{year:2020,month:2}');
    const item = fromAniEntry({ id: 9, status: 'REPEATING', score: 75, progress: 12, repeat: 2, updatedAt: 50, startedAt: { year: 2019 }, completedAt: {}, media: { id: 3, idMal: 30, episodes: 12, title: { english: 'Eva', romaji: 'Evangelion' }, coverImage: { large: 'https://img.test/e.jpg' } } });
    expect(item).toMatchObject({ id: '30', aniId: 3, entryId: 9, status: 'completed', score: 8, progress: 12, rewatched: 2, started: '2019', updated: 50000, title: 'Eva', en: true });
    expect(fromAniEntry({ id: 1, status: 'CURRENT', media: { id: 2, idMal: null } })).toBeNull();
  });
  it('captures and clears the token', () => {
    const s = store(); const replaceState = vi.fn();
    expect(captureToken({ hash: '#access_token=abc.def&token_type=Bearer', pathname: '/', search: '' }, { replaceState }, s)).toBe('abc.def');
    expect(s.getItem('atl:anilist-token')).toBe('abc.def');
    expect(replaceState).toHaveBeenCalledWith(null, '', '/');
    expect(captureToken({ hash: '#welcome', pathname: '/', search: '' }, { replaceState }, s)).toBeNull();
  });
});

describe('two-way sync', () => {
  it('copies each side to the other, and the newer change wins', () => {
    const mal = [e(1, 'completed', { score: 9 }), e(2, 'watching', { progress: 3, updated: 5000 }), e(3, 'plan_to_watch', { started: '2020-01-01' })];
    const ani = [e(2, 'watching', { progress: 1, aniId: 22 }), e(3, 'dropped', { aniId: 33, updated: 9000 }), e(4, 'completed', { score: 7, aniId: 44 })];
    const plan = planSync(mal, ani);
    expect(plan.toAni).toEqual([{ id: '1', status: 'completed', score: 9, progress: 0 }, { id: '2', aniId: 22, status: 'watching', score: 0, progress: 3 }, { id: '3', aniId: 33, status: 'dropped', score: 0, progress: 0, started: '2020-01-01' }]);
    expect(plan.toMal).toEqual([{ id: '3', status: 'dropped', score: 0, progress: 0, started: '2020-01-01' }, { id: '4', status: 'completed', score: 7, progress: 0 }]);
    expect(plan.merged.map((m) => [m.id, m.status])).toEqual([['1', 'completed'], ['2', 'watching'], ['3', 'dropped'], ['4', 'completed']]);
    expect(plan.both).toEqual(['2', '3']);
  });
  it('treats equal entries as synced (a score of 75 is an 8)', () => {
    const plan = planSync([e(1, 'completed', { score: 8 })], [e(1, 'completed', { score: 8, aniId: 1 })]);
    expect(plan.toAni.length + plan.toMal.length).toBe(0);
  });
  it('copies a removal when the show was on both last time, but not many at once', () => {
    const plan = planSync([e(1, 'completed'), e(2, 'completed')], [e(2, 'completed', { aniId: 2 })], new Set(['1', '2']));
    expect(plan.delMal.map((m) => m.id)).toEqual(['1']);
    expect(plan.toAni).toEqual([]);
    const many = Array.from({ length: 30 }, (_, i) => e(i + 1, 'completed'));
    const safe = planSync(many, [], new Set(many.map((m) => m.id)));
    expect(safe.delMal).toEqual([]);
    expect(safe.toAni).toHaveLength(30);
  });
  it('carries out a plan, and only pairs what reached both sides', async () => {
    const plan = planSync([e(1, 'completed', { finished: '2020-05' }), e(2, 'watching')], [e(3, 'completed', { aniId: 3, finished: '2021-02-03' })]);
    const saved = [];
    const mal = [];
    const out = await applySync(plan, {
      ani: { ids: async () => new Map([['1', 11]]), save: async (part) => saved.push(...part), remove: async () => {} },
      writeMal: async (c) => { mal.push(c); return { status: 200, body: {} }; },
    });
    expect(saved.map((s) => s.aniId)).toEqual([11]);
    expect(mal).toEqual([{ id: '3', status: 'completed', score: 0, progress: 0, finished: '2021-02-03' }]);
    expect(out).toMatchObject({ toAni: 1, toMal: 1, missing: 1 });
    expect([...out.paired].sort()).toEqual(['1', '3']);
  });
});

describe('sync and AniList limits', () => {
  it('waits when AniList is busy, goes on in smaller batches, and copies everything', async () => {
    const mal = Array.from({ length: 45 }, (_, i) => e(i + 1, 'completed'));
    const plan = planSync(mal, []);
    const sizes = [];
    let busyOnce = true;
    const waits = [];
    const out = await applySync(plan, {
      ani: {
        ids: async (ids) => new Map(ids.map((id) => [id, Number(id) + 1000])),
        save: async (part) => { if (busyOnce && sizes.length === 1) { busyOnce = false; throw Object.assign(new Error('AniList is busy'), { busy: true }); } sizes.push(part.length); },
        remove: async () => {},
      },
      writeMal: async () => ({ status: 200 }),
      wait: async (ms) => { waits.push(ms); },
    });
    expect(waits).toEqual([60000]);
    expect(sizes).toEqual([20, 10, 10, 5]);
    expect(out).toMatchObject({ toAni: 45, error: null });
    expect(out.paired.size).toBe(45);
  });
  it('stops on other errors and keeps what was copied', async () => {
    const plan = planSync(Array.from({ length: 30 }, (_, i) => e(i + 1, 'completed')), []);
    let calls = 0;
    const out = await applySync(plan, {
      ani: { ids: async (ids) => new Map(ids.map((id) => [id, 1])), save: async () => { if (++calls === 2) throw new Error('nope'); }, remove: async () => {} },
      writeMal: async () => ({ status: 200 }),
      wait: async () => {},
    });
    expect(out.toAni).toBe(20);
    expect(out.error.message).toBe('nope');
  });
});
