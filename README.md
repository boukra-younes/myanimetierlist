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
Built: import (username, export file, example), tier board, multiple lists, undo/redo, JSON export/import,
local and account backups, tier templates, board backgrounds, random pick, recent activity, Library with filters and bulk actions, Statistics, details panel, For you, Seasonal, watchlist, Play modes (tournament, Wrapped, swipe), MAL login, conflict-safe sync.


Known limits: PNG export of the board is not built. Browser tests: `npm run test:e2e` (first run `npx playwright install chromium`). No accessibility scan. Vercel caps a request
body at 4.5 MB, below the app's 6 MB workspace cap, so a very large workspace would fail to sync (it stays on the device).
