import { describe, expect, it } from 'vitest';
import { MAX_QUEUE, dequeue, enqueue, readQueue, shift, tidyQueue } from '../src/lib/queue.js';

describe('watch queue', () => {
  it('reads what was stored and ignores anything else', () => {
    expect(readQueue('["3","1",2,"3"]')).toEqual(['3', '1', '2']);
    expect(readQueue('nonsense')).toEqual([]);
    expect(readQueue('{"a":1}')).toEqual([]);
    expect(readQueue(null)).toEqual([]);
    expect(readQueue('["x","12"]')).toEqual(['12']);
  });
  it('drops shows that left Plan to Watch', () => {
    expect(tidyQueue(['1', '2', '3'], { 1: {}, 3: {} })).toEqual(['1', '3']);
    expect(tidyQueue(['1', '2', '3'], { 1: {}, 2: {}, 3: {} }, { 1: { status: 'completed' }, 3: { status: 'plan_to_watch' } })).toEqual(['2', '3']);
  });
  it('adds to the end without duplicates and stops at the limit', () => {
    expect(enqueue(['1', '2'], ['2', '3'])).toEqual(['1', '2', '3']);
    expect(enqueue([], Array.from({ length: MAX_QUEUE + 5 }, (_, i) => String(i + 1)))).toHaveLength(MAX_QUEUE);
  });
  it('removes and moves one show', () => {
    expect(dequeue(['1', '2', '3'], '2')).toEqual(['1', '3']);
    expect(shift(['1', '2', '3'], '3', -1)).toEqual(['1', '3', '2']);
    expect(shift(['1', '2', '3'], '1', -1)).toEqual(['1', '2', '3']);
    expect(shift(['1', '2', '3'], '3', 1)).toEqual(['1', '2', '3']);
    expect(shift(['1', '2'], '9', 1)).toEqual(['1', '2']);
  });
});
