// True for a page that stays in place under a show's or series' own page: it keeps what it was doing, but must not
// answer the keyboard or hold on to the window.
import { createContext } from 'react';

export const Covered = createContext(false);
