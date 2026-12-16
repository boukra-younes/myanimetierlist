// The watch queue: Plan to Watch shows in the order the person wants to start them. Stored as a list of ids in an
// account preference; ids that left Plan to Watch (started, removed) are dropped whenever the queue is read.
export const MAX_QUEUE = 50;

export function readQueue(raw) {
  try {
    const v = JSON.parse(raw || '[]');
    return Array.isArray(v) ? [...new Set(v.map(String).filter((id) => /^\d{1,8}$/.test(id)))].slice(0, MAX_QUEUE) : [];
  } catch { return []; }
}

/** Only shows still in Plan to Watch stay queued. */
export const tidyQueue = (queue, watchlist) => queue.filter((id) => watchlist[id]);

/** Adds to the end; shows already queued keep their place. */
export const enqueue = (queue, ids) => [...new Set([...queue, ...ids.map(String)])].slice(0, MAX_QUEUE);

export const dequeue = (queue, id) => queue.filter((q) => q !== id);

/** Moves one show up (-1) or down (+1). */
export function shift(queue, id, by) {
  const i = queue.indexOf(id), j = i + by;
  if (i < 0 || j < 0 || j >= queue.length) return queue;
  const next = [...queue];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}
