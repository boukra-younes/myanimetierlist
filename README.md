# Anime Tier List

React + Vite app, deployed on **Vercel** with **Supabase** for account storage.

## Run
```
npm install
npm run dev     # interface only (no username import, login or account saving)
npm test
npm run build
npx vercel dev  # interface + api/ functions
```

## Deploy (Vercel)
Environment variables (server only): `MAL_CLIENT_ID`, `MAL_CLIENT_SECRET`, `SESSION_SECRET`,
`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`. See `SUPABASE_SETUP.md`.
MyAnimeList API app: type *web*, redirect URL `https://YOUR-DOMAIN/api/callback`.

## Layout
`shared/` data model (browser + server) · `server/` handlers · `api/` Vercel entry points · `src/` interface · `tests/`

## Status
Built: import (username, export file, example), tier board, one list per person, undo/redo, JSON export/import,
local and account backups, tier templates, board backgrounds, random pick, recent activity, Library with filters and bulk actions, Statistics, details panel, For you, Seasonal, watchlist, Play modes (knockout, double elimination and ranking-duel tournaments, optionally one title per series; Wrapped), swipe discovery as the first tab of Discover (decks, rank-as-you-swipe, undo, full screen), MAL login, conflict-safe sync.


Known limits: PNG export of the board is not built, and there is no accessibility scan. Browser tests: `npm run test:e2e`
(first run `npx playwright install chromium`). When logged in, your MyAnimeList is loaded on page open (Settings controls which list and statuses).
The Library has poster and row views, grouping, bulk actions and CSV export.
For you has a spotlight pick, mood filters and themed shelves. Plan to Watch never goes onto a tier list; it lives on the watch-later shelf.
Titles are shown in English where MyAnimeList or AniList has one; the original name stays searchable.
Adding a show or saving it for later asks before putting its sequels and prequels on Plan to Watch; OVAs, specials and side stories are offered after adding it as watched.
The Library includes Plan to Watch; removing a show from it also removes a Plan to Watch entry from MyAnimeList.
Visitors who are not logged in see a sign-in screen (with a guest option); account controls are in Settings.
The avatar menu opens a profile page (MyAnimeList statistics, collection summary, achievements, data download).
Discover has MyAnimeList rankings, browsing by genre and year, search, filters, sorting and a poster view.
Removing a show asks which of its sequels and prequels to take off Plan to Watch.
If you have watched a season or its movie version, the other one is not suggested.
For you labels story movies, standalone films and side stories; side material has its own row.
Sync sends large workspaces gzipped, so Vercel's 4.5 MB body limit does not
restrict the 6 MB workspace cap. The browser's own local storage (often about 5 MB per site) can fill before that cap.
