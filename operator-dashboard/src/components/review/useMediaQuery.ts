import { useSyncExternalStore } from 'react';

/** Live `matchMedia`. The review page needs it in JS, not just CSS: a wide
 *  screen auto-selects the first document, a phone shows the list first. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    onChange => {
      const mql = window.matchMedia(query);
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
