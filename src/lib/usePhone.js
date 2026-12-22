import { useSyncExternalStore } from 'react';

// The same width as the "tab" breakpoint in the stylesheet: below it the site has its phone layout.
const query = typeof window === 'undefined' ? null : window.matchMedia?.('(max-width: 860px)');
const watch = (changed) => {
  query?.addEventListener?.('change', changed);
  return () => query?.removeEventListener?.('change', changed);
};

/** Whether the window has the phone layout, for the few places where the markup differs and not only the styles. */
export const usePhone = () => useSyncExternalStore(watch, () => !!query?.matches, () => false);
