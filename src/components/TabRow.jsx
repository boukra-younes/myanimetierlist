import { useEffect, useRef } from 'react';
import { TAB_ROW } from '../lib/ui.js';

/** A row of choices. On a touch phone it is one line to swipe, and the chosen one is brought into view. */
export default function TabRow({ label, value, className = '', children }) {
  const row = useRef(null);
  useEffect(() => {
    const el = row.current;
    const on = el?.querySelector("[aria-pressed='true'], [aria-current='true']");
    if (!on || el.scrollWidth <= el.clientWidth) return;
    const box = el.getBoundingClientRect();
    const spot = on.getBoundingClientRect();
    el.scrollBy({ left: spot.left + spot.width / 2 - (box.left + box.width / 2), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [value]);
  return <div ref={row} className={`${TAB_ROW} ${className}`} role="group" aria-label={label}>{children}</div>;
}
