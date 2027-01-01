# Anime Tier List

React + Vite app, deployed on **Vercel** with **Supabase** for account storage.

## Run
Needs Node 22.12 or later.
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

## Phone apps (Android and iPhone)
`android/` and `ios/` are Capacitor projects that open the live site (`server.url` in `capacitor.config.json`), so
the MyAnimeList login, the account and every feature work exactly as on the web, and a deploy updates the apps too.
Only what a phone app does differently is added, and only inside the apps (`src/lib/native.js`): links to other
sites open in an in-app browser, and Android's back button closes the open sheet or dialog, then returns to the
Editor, then leaves the app. With no connection the app shows `native/www/offline.html`.
Logging in runs in that in-app browser, because Google sign-in on MyAnimeList refuses to run inside an app: the
browser then opens `com.myanimetierlist.app://login` with a sealed one-time code, which only the app that started
the login can turn into its session (`server/auth.js`). App builds before 2 log in inside the app, as before.

Needs Node 24. Android: Android Studio (or JDK 21 and the Android SDK). iPhone: a Mac with Xcode.
```
npm run android            # sync, then open in Android Studio: Run, or Build > Build APK(s)
cd android && ./gradlew assembleDebug   # or build a test APK from the command line (gradlew.bat on Windows)
npm run ios                # sync, then open in Xcode: pick a phone and Run
npm run native:sync        # after changing capacitor.config.json or adding a Capacitor plugin
npm run native:assets      # after changing the logo: redraws app icons and launch screens
```
If the site moves to another address, change `server.url` in `capacitor.config.json` and the two addresses in
`native/www`, then sync. The app id `com.myanimetierlist.app` cannot change once an app is in a store.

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
Adding a show or saving it for later shows the rest of its story (`src/lib/family.js`): the main story in watch order, ticked, and what is optional (other versions, side stories, spin-offs, recaps), not ticked. Everything chosen goes to Plan to Watch unless another status is picked. `GET /api/anime?story=ID` answers with the whole family at once.
Save poster (in a show's details) saves any of its posters on MyAnimeList or AniList in a chosen width, as JPG or PNG (`src/lib/poster.js`). The originals are 400 to 460 pixels wide; larger sizes are enlarged.
Saved pictures and backups go to the browser's downloads (`src/lib/saveFile.js`). The phone apps need build 12 (3.1): Android puts pictures in the gallery album "Tier List" and backups in Download/Tier List; the iPhone app opens the share sheet.
The Library includes Plan to Watch; removing a show from it also removes a Plan to Watch entry from MyAnimeList.
Visitors who are not logged in see a sign-in screen (with a guest option); account controls are in Settings.
The avatar menu opens a profile page: your anime type (`src/lib/animeType.js`), a top five you can pin, goals, achievements and a comparison with a friend. MyAnimeList's own numbers, taste and activity are in Statistics, recommendations in Discover, game records in Play, and backups and data download in Settings.
Discover has MyAnimeList rankings, browsing by genre and year, search, filters, sorting and a poster view.
Removing a show asks which of its sequels and prequels to take off Plan to Watch.
If you have watched a season or its movie version, the other one is not suggested, and is not ticked when the rest of a story is offered.
For you labels story movies, standalone films and side stories; side material has its own row.
Sync sends large workspaces gzipped, so Vercel's 4.5 MB body limit does not
restrict the 6 MB workspace cap. The browser's own local storage (often about 5 MB per site) can fill before that cap.


## Episode alerts

The Currently watching shelf shows how many new episodes of an airing show are out. In the phone app (build 3, version 1.2, and later) Settings has "Episode alerts": it plans local notifications for the next episodes of shows with the status Watching, two weeks ahead, and plans them again each time the app opens. Nothing is sent from a server. The website cannot send notifications; it only shows the count.

## Home-screen widgets (Android)

The Android app has eight widgets (from build 13; the look and the full refresh from build 14, version 3.3): Watching, Watching (one show), Up next, the two together, New episodes, Tier list, Discover and Statistics. Settings > Widgets puts one on the home screen.

- The page gives the widgets a copy of what they show through the `Widgets` plugin (`src/lib/widgets.js`, `src/lib/useWidgets.js`; native side in `android/app/src/main/java/com/myanimetierlist/app/widgets/`).
- A change made on a widget shows at once and is sent by `WidgetSync` to `POST /api/mallist` with the app's own login, also with the app closed; without a connection it waits. `ani: true` makes the server save it to AniList too. When AniList counts the show in parts, or the login has run out, it waits for the app to open.
- Changes stay in a list until the page has taken them (`applyEdits`), so the board, the activity and the queue have them too.
- Every hour, and on Refresh, the widgets ask `GET /api/mal?widgets=1` (`server/widgets.js`) for everything they show except Discover: the saved account put together with what MyAnimeList and AniList say now. An older copy never replaces a newer one (`rev`), and a queue the app could not save yet stays.
- `cd android && ./gradlew testDebugUnitTest` tests them without a phone; with `PICTURES=<folder>` it also draws them. The previews in `res/drawable-nodpi` and `res/drawable-night-nodpi` are those pictures.

An iPhone has no widgets yet: they need a WidgetKit extension made in Xcode on a Mac.

## AniList

- Log in with MyAnimeList or AniList. AniList uses its browser login with the public client id `60445` (redirect URL
  `https://myanimetierlist.vercel.app/`); no client secret is used or needed.
- Settings and Profile can link the other site to the same account (store `accounts` in the `kv` table). Either login
  then opens it, and the tokens are kept sealed with the account so every device can use both.
- With both linked, the two lists are kept the same each time the app opens: the side changed last wins, a show on one
  side only is copied to the other, and a show removed from one side since the last sync on this device is removed from
  the other (only a few at a time; many at once are copied back instead). Edits made in the app go to both.
- The phone app needs build 4 (1.3) for the AniList login, which opens inside the app.
