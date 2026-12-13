# Anime Tier List (React + Vite)

Rank your MyAnimeList anime in a tier list. Log in with MyAnimeList to save your tier list to your account.

## Project layout

```
index.html                 page shell
shared/schema.js           data model v2: validation, migration, merge, JSON export/import (used by browser AND functions)
src/main.jsx               React entry
src/App.jsx                app wiring: views, keyboard shortcuts, login + sync
src/components/            Header, Loader, TierBoard, Pool, DropZone, AnimeCard,
                           ListBar (list switcher + undo/redo), ListsView (My Lists), ConfirmDialog
src/lib/tierState.js       board reducer for ONE tier list (move, tiers, auto-rank...)
src/lib/store.js           workspace reducer: many lists, active list, undo/redo history
src/lib/storage.js         browser (localStorage) persistence + v1 -> v2 migration
src/lib/snapshots.js       automatic local snapshots (pure planner + localStorage)
src/lib/mal.js             loading lists (username, export file, AniList covers)
src/lib/account.js         login / save / backup API calls
netlify/functions/mal.mjs        GET /api/mal             fetches a MAL list
netlify/functions/auth.mjs       /api/login, /api/callback, /api/logout, /api/me
netlify/functions/tierlist.mjs   GET/PUT /api/tierlist, GET /api/tierlist/backups   (Netlify Blobs)
netlify/lib/session.mjs          signed login cookie
tests/                     Vitest: schema/migrations/merge, reducer + undo/redo, the tierlist function
```

## Data model

Everything a person owns is one **workspace**: `{ version: 2, lists: { [id]: List }, deleted: { [id]: time } }`.
A **list** is `{ version, id, title, description, visibility, createdAt, updatedAt, settings, items, pool, tiers }`.
Data from the earlier single-list version is migrated automatically (in the browser and on the server); the old
`mal-tierlist-v1` browser key is never modified, so it remains as a backup.

JSON exports look like `{ app: "anime-tier-list", schemaVersion: 2, kind: "tierlist" | "workspace", ... }`.
Importing always creates **new** lists; it never overwrites an existing one.

## Saving and sync

* Edits are saved to this browser immediately and to your account ~1 second later (when logged in).
* The account copy has a revision number. If another device saved first, the server answers 409 with its copy and the
  browser merges list by list (most recently edited copy of each list wins; deletions are remembered) and saves again.
* Failed saves are retried (and when the browser comes back online); edits are never lost while offline.
* A badge in the header shows the state: saved on this device (not logged in), unsaved, saving, saved, offline, or error.
* This browser also keeps the latest 5 automatic snapshots (before your next change, at most every 15 minutes, and before
  anything that removes most of your anime), so people who never log in can restore too.
* The server keeps up to 10 snapshots (at most one per 30 minutes, plus one before any save that removes more than half your
  anime). **My Lists -> Backups** restores a snapshot as new lists.

## Environment variables (Netlify → Project configuration → Environment variables)

```
MAL_CLIENT_ID=...
MAL_CLIENT_SECRET=...
SESSION_SECRET=any-long-random-text
```

The MAL app's redirect URL must be `https://YOUR-SITE.netlify.app/api/callback`.

## Run on your computer

```
npm install
npx netlify-cli dev
```

Opens http://localhost:8888 with the React app and the functions together. To test login locally, put the
three variables in a `.env` file in this folder and add `http://localhost:8888/api/callback` as the
redirect URL in your MAL app (MAL allows only one, so switch it back before using the live site).

`npm run dev` runs only the React app (no username lookup, login or saving).

## Tests

```
npm test
```

## Deploy

```
npm install
npx netlify-cli deploy --prod --build
```

Choose "Link this directory to an existing project" and pick your site the first time.
