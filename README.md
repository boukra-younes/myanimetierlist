# Anime Tier List (React + Vite)

> **Deployment target: Vercel (not Netlify).** The site is deployed on Vercel, with **Supabase** as the account database. Netlify and Cloudflare Pages support exists in the code as unused alternatives; ignore them unless you move hosts.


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

## Export and sharing

* **Export PNG** draws the list on a canvas (no page screenshot), with options for titles, scores, username, unranked
  shows and a compact or spacious layout. Very large lists are exported at a lower resolution.

* New functions: `img.mjs` (`GET /api/img`, a cover relay
  limited to the MyAnimeList and AniList image hosts). No new environment variables.
* The first time a browser syncs with an account, the account's lists win; different local rankings are kept as a
  separate "(from this browser)" list.

## Statistics, library and board tools

* **Statistics** is computed from the open list. "MAL score" means the score you gave the show. Genres and years come
  from MyAnimeList when a list is loaded, or from AniList through "Fetch missing genres and years".
* **Library** searches, filters and sorts without changing the list, and does bulk move / unrank / remove.
* **Locked tiers** can't be edited by dragging, bulk actions, auto-fill, clear or templates.
* **Templates** save tier names and colours and sync with your account.
* Keyboard, with a card focused: arrows move around, Shift+arrows move the show, 1-9 send to a tier, 0 unranks.

## Details, recommendations and seasons

* **Information panel**: click or tap a show (Enter on a focused card). It has tier buttons, so ranking on a phone is
  still two taps; **Choose a spot** picks the card up so you can tap an exact position. Dragging works as before.
* Data comes from AniList (from the browser) and MyAnimeList (`netlify/functions/anime.mjs`, needs `MAL_CLIENT_ID`).
  Without the MAL key the panel still works, but MAL score and popularity rank show as unavailable. Unknown values are
  never filled in, and AniList's average is always labelled as AniList's.
* **For you** is rule-based (`src/lib/recommend.js`): tiers, your scores and completed shows pick the favourites;
  their sequels and relations, AniList users' recommendations, and your genres and themes pick the suggestions, each
  with its reasons. Dismissals sync with your account.
* **Seasonal** lists the current and next two seasons with a watchlist, which syncs and is included in JSON exports.
* **Caching**: metadata is kept in IndexedDB (details 7 days, airing shows 12 hours, seasons 6 hours, MAL 1 day), and
  an expired copy is used if a source is down. All AniList requests share one queue capped at 30 a minute.


## Environment variables (Vercel → Project → Settings → Environment Variables)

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

## Deploy (Netlify — optional alternative, not used)

```
npm install
npx netlify-cli deploy --prod --build
```

Choose "Link this directory to an existing project" and pick your site the first time.

## Editing your real MyAnimeList
Logged in, the info panel of any listed show has **MAL status** and **Score** dropdowns (`POST /api/mallist`).
Adding a show from For you / Seasonal puts it in Unranked as *Plan to Watch*, here and on MAL. Log out and in once so
the login carries MAL's write permission. Tokens live in an HttpOnly signed cookie, never in page JavaScript.

## Deploy (Netlify — optional alternative, not used)
Environment variables (Project configuration -> Environment variables): `MAL_CLIENT_ID`, `MAL_CLIENT_SECRET`, `SESSION_SECRET`.
MAL app Redirect URL: `https://YOUR-SITE.netlify.app/api/callback`.
```bash
npm ci && npm test && npm run build   # verify locally
npx netlify-cli dev                   # local site + functions at :8888
npx netlify-cli deploy --prod         # or push to main with the repo linked
```

## Production checklist (Netlify — optional alternative, not used)

Required environment variables (Netlify → Project configuration → Environment variables, scope: Functions; never `VITE_`-prefixed, which would ship to the browser):

| Variable | Used by | Notes |
| --- | --- | --- |
| `MAL_CLIENT_ID` | login, `/api/anime`, `/api/mal` | from your MyAnimeList API app |
| `MAL_CLIENT_SECRET` | login, token refresh | server-only |
| `SESSION_SECRET` | signs the login and token cookies | long random text; changing it logs everyone out |

No other variables are needed. Netlify Blobs needs no configuration on Netlify (it is automatic); `netlify.toml` already sets Node 22, `dist` as publish directory and `netlify/functions` for functions. Every function declares its own `/api/*` path, and the app is a single page, so no redirects are required.

```bash
npm install
npm test                          # unit + API tests
npm run build                     # production build into dist/
npx netlify-cli dev               # local site + functions at http://localhost:8888
npx netlify-cli deploy --prod --build   # deploy (or push to the linked branch)
```

Security notes: cookies are `HttpOnly; Secure; SameSite=Lax`; state-changing endpoints refuse cross-site requests; images are relayed only from two allow-listed hosts; a Content-Security-Policy is set in `netlify.toml`. The MAL access/refresh tokens live in a signed (not encrypted) HttpOnly cookie, so the owner's own browser could read them, but page scripts cannot; logging out clears them.

## Deploy on Cloudflare Pages (optional alternative, not used)

The same app runs on Cloudflare Pages (Netlify keeps working too). `functions/api/*` are thin Pages Functions that call the same handlers; tier lists and backups are stored in an **R2 bucket** (conditional writes keep two devices from overwriting each other). Settings: `wrangler.toml`; security headers: `public/_headers`.

One-time setup:
```bash
npx wrangler login
npx wrangler r2 bucket create anime-tier-list-data          # must match wrangler.toml
npx wrangler pages project create anime-tier-list --production-branch main
npx wrangler pages secret put MAL_CLIENT_ID --project-name anime-tier-list
npx wrangler pages secret put MAL_CLIENT_SECRET --project-name anime-tier-list
npx wrangler pages secret put SESSION_SECRET --project-name anime-tier-list    # long random text
```
Then deploy, and set the MAL app's Redirect URL to `https://<your-project>.pages.dev/api/callback` (or your custom domain):
```bash
npm run cf:deploy        # = npm run build && wrangler pages deploy dist
npm run cf:dev           # local preview with a simulated R2 bucket (secrets: add --binding NAME=value)
```
Alternatively connect the GitHub repo in the Cloudflare dashboard (Workers & Pages → Create → Pages → Connect to Git) with build command `npm run build` and output directory `dist`; add the three variables as encrypted secrets under Settings → Variables and Secrets. The R2 binding `TIERLISTS` comes from `wrangler.toml`. Without it `/api/tierlist` answers 503 and the app keeps working from this device.

## Deploy on Vercel (the deployment target)

`api/*.js` are the Vercel entry points for the same handlers (Netlify and Cloudflare keep working). `vercel.json` sets the build (`npm run build` → `dist`) and the security headers. Tier lists need a Redis database, since Netlify Blobs doesn't exist on Vercel: add **Upstash for Redis** from the Vercel Marketplace (Project → Storage → Create/Connect). It injects `KV_REST_API_URL` and `KV_REST_API_TOKEN`, which the app detects automatically (plain `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` also work). Without it, login works but saving to the account fails and the app keeps your lists on the device.

1. Import the GitHub repo in Vercel (Framework preset: Vite; no other settings needed), or run `npx vercel --prod` from the project root.
2. Project → Settings → Environment Variables (Production): `MAL_CLIENT_ID`, `MAL_CLIENT_SECRET`, `SESSION_SECRET`.
3. In your MyAnimeList API app set the Redirect URL to `https://YOUR-DOMAIN/api/callback`.
4. Redeploy (environment variables only apply to new deployments), then check `https://YOUR-DOMAIN/api/me`: it should answer `{"error":"not logged in"}` (401), not an HTML page.

Redis requests are capped by your Upstash plan (about 1 MB on the free tier), so a very large account may need a paid plan.

## Supabase storage (the database used with Vercel)

Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (server-side only) and run the SQL in `SUPABASE_SETUP.md` once; account saves then go to a Postgres table, on Netlify, Cloudflare Pages or Vercel alike. It takes priority over Redis and Blobs.
