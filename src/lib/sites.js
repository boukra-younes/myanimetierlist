// The list sites the account logged in is linked to, for messages that say where a change goes.
import { createContext, useContext } from 'react';

/** "MyAnimeList", "AniList" or both; empty when nobody is logged in. */
export const siteNames = (user) => [user?.mal && 'MyAnimeList', user?.ani && 'AniList'].filter(Boolean).join(' and ');
export const Sites = createContext('');
export const useSites = () => useContext(Sites);
/** Said in place of a warning about the sites when nobody is logged in. */
export const NOT_LOGGED_IN = 'You are not logged in, so nothing changes on MyAnimeList or AniList.';
