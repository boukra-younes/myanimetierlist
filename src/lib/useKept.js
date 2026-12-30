import { useCallback, useState } from 'react';

const kept = new Map();

/** Back to how it was at the start. */
export const forgetKept = (...names) => names.forEach((name) => kept.delete(name));

/**
 * Like useState, but the value is still there when the page is come back to (until the site is loaded again).
 * `instead`: a value that was asked for, which replaces what was kept.
 */
export function useKept(name, initial, instead) {
  const [value, setValue] = useState(() => {
    if (instead !== undefined) { kept.set(name, instead); return instead; }
    return kept.has(name) ? kept.get(name) : typeof initial === 'function' ? initial() : initial;
  });
  const set = useCallback((next) => setValue((now) => {
    const to = typeof next === 'function' ? next(now) : next;
    kept.set(name, to);
    return to;
  }), [name]);
  return [value, set];
}
