# Anime Tier List (React + Vite)

Rank your MyAnimeList anime in a tier list. Log in with MyAnimeList to save your tier list to your account.

## Project layout

```
index.html                 page shell
src/main.jsx               React entry
src/App.jsx                app state, login + auto-save
src/components/            Header, Loader, TierBoard, Pool, DropZone, AnimeCard
src/lib/tierState.js       tier list reducer + browser storage
src/lib/mal.js             loading lists (username, export file, AniList covers)
src/lib/account.js         login / save API calls
netlify/functions/mal.mjs        GET /api/mal       fetches a MAL list
netlify/functions/auth.mjs       /api/login, /api/callback, /api/logout, /api/me
netlify/functions/tierlist.mjs   GET/PUT /api/tierlist  (Netlify Blobs)
netlify/lib/session.mjs          signed login cookie
```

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

## Deploy

```
npm install
npx netlify-cli deploy --prod --build
```

Choose "Link this directory to an existing project" and pick your site the first time.
