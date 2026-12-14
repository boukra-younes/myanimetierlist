# Anime Tier List — full functional specification

> **Deployment target: Vercel (not Netlify).** The site is deployed on Vercel, with **Supabase** as the account database. Netlify and Cloudflare Pages support exists in the code as unused alternatives; ignore them unless you move hosts.


Complete, feature-by-feature description of the application, written so the project can be rebuilt from scratch. Everything listed was requested during the project and exists in the current build. (`PROJECT_BRIEF.md` is the short version of this document.)

---
## 0. Product definition

**What:** a personal anime tier-list web app for **MyAnimeList (MAL)** users. The user brings their MAL list (username, export file or example), ranks shows into tiers by dragging covers, manages several lists, studies their own taste through statistics, discovers new anime, plays three optional interactive modes, exports images, and optionally logs in with MAL to sync lists across devices and edit their real MAL list (status and score).

**Single-user, anime-only.** Explicitly excluded: social features, community pages, public profiles or share links, following/other-user accounts, comments, manga.

**Principles:** local-first (works with no login), never lose data, never claim "saved" before it is confirmed, never overwrite the user's ranking without an explicit, undoable action, optional features stay optional and uncluttered, no secrets in the browser.

**Stack:** React 18 + Vite 5 (plain JS), Vitest 2. Serverless handlers as plain `Request → Response` functions, **deployed on Vercel** (`api/*.js`) with **Supabase** as the account database (Netlify/Cloudflare adapters exist but are unused). Data from AniList GraphQL (browser) and the MAL API (server). Runtime dependencies: `react`, `react-dom`, `@netlify/blobs` only.

---
## 1. Data model

### 1.1 Workspace (what is stored locally and in the account)
```
{ version: 2,
  lists:     { [listId]: List },
  deleted:   { [key]: deletedAtMs },          // tombstones: list/template ids, "w_<key>" watchlist, "d_<malId>" dismissed
  templates: { [id]: Template },
  watchlist: { [key]: WatchEntry },
  dismissed: { [malId]: atMs } }
```
### 1.2 List
`{ version, id, title, description, visibility("private"), createdAt, updatedAt, settings{titles, scores, compact?, comfy?, background?}, items{[malId]: Item}, pool[ids], tiers[{id, name, color, items[ids], locked?}], activity?[events] }`

### 1.3 Item
`{ id(MAL id), title, status, score(0–10), img?, genres?, year?, format?, studio?, altTitles?, members?, alPopularity?, addedAt?, rankedAt? }`
- `addedAt` is stamped when imported/added, `rankedAt` when moved into a tier.
- An item is in exactly one place: a tier or the pool.

### 1.4 Activity events (feeds Anime Wrapped)
`{ t: timestamp, k: "r"(ranked/moved) | "u"(unranked), id, to?: tierId }`, capped at 4000 per list, written automatically when the board changes (including undo/redo). Adds are derived from `item.addedAt`.

### 1.5 Limits and validation (server and client, same code in `shared/`)
Lists 50, items 5000, tiers 30, title 120, description 500, item title 300, tier name 40, image URL 500, watchlist 500, dismissed 2000, templates 20, tombstones 2000 (90-day TTL), workspace 6 MB, import 8 MB. Ids must match `[A-Za-z0-9_-]{1,40}`, colours `#rrggbb`. Strict validation on the server (`SchemaError` → 400), forgiving sanitisation when reading old/imported data.

### 1.6 Defaults
Default tiers S `#ff7f7f`, A `#ffbf7f`, B `#ffdf7f`, C `#ffff7f`, D `#bfff7f`, F `#7fbfff`. Default list "My Anime Rankings". 11-colour palette. Board backgrounds: theme default, presets *midnight, forest, dusk, paper*, or any custom colour.

### 1.7 Migrations
Single-list data from the first version is migrated on read (`migrateAny`) into a v2 workspace; the original is snapshotted before the first overwrite; a page loaded before an upgrade can never overwrite v2 data (409 "reload").

---
## 2. Getting anime in

### 2.1 Import from MAL username
- Text field "MyAnimeList username", validated (2–16 letters, digits, `-`, `_`).
- Choose which statuses to import: **Completed**, **Watching**, **On-hold / dropped** (and Plan to Watch where applicable); at least one must be ticked.
- Fetched through the server (`/api/mal`) so the public MAL list is read without exposing credentials; paginated with progress messages; clear errors (user not found, private list, wrong `MAL_CLIENT_ID`).
- Username remembered as a preference.

### 2.2 Import from a MAL export file
"Choose MAL export file" accepts `.xml` or `.xml.gz`; parsed in the browser; same status filters; username read from the file.

### 2.3 Example list
"Try an example list" loads a sample so the app can be explored with no account.

### 2.4 Covers
After import, missing covers are fetched in batches (AniList), cached in IndexedDB; failure degrades to titles only with a message (never blocks the import).

### 2.5 Import rules
Imported shows go to the unranked pool; existing ranking is preserved when re-importing (merge by MAL id, new shows appended); invalid files are rejected with a clear message and change nothing; the importer panel is open when the list is empty and collapsed otherwise.

### 2.6 Adding single anime
Anywhere a show appears (recommendations, seasonal, swipe, info panel) an **Add to my list** action puts it in the unranked pool of the active list, de-duplicated by MAL id, and (logged in) sets it to **Plan to Watch** on the user's real MAL list.

---
## 3. The tier board (centrepiece)

### 3.1 Structure
Rows = tiers. Each row: coloured **label** (editable name), **drop zone** with cards, **tools** column. Below: the **Unranked pool**. A counts line ("400 anime · 320 ranked · 80 unranked"), a density selector and a Fullscreen button sit above.

### 3.2 Moving shows
- **Drag and drop** (HTML5) between tiers and the pool; a drop marker shows the exact insertion point (before a card, or end of row); zones highlight when hovered; dragging dims the source card.
- **Tap/click to select, then tap a tier** (or the pool) to place — the reliable path on touch; selecting is toggled by tapping again; Esc deselects; selected cards show an outline plus a tick (not colour-only).
- **Keyboard:** arrows move focus between cards; **Shift+arrows** move the focused show within/between tiers; **1–9** send to that tier; **0 / Backspace** sends to Unranked; **Enter/Space** opens details (or places the selected show); `/` focuses search; `?` shows shortcuts.
- **Multi-select and bulk move** from the Library (see §5).
- Locked tiers refuse drops and moves (striped background, no tools).

### 3.3 Tier editor (per tier)
- **Rename** by clicking the name (max 40 chars).
- **Reorder** ▲▼, **add tier** (max 30), **duplicate tier** (copies name/colour, optionally contents), **delete tier** with a choice of where its shows go (Unranked or another tier), with confirmation.
- **Change colour** (colour picker) per tier.
- **Lock / unlock** a tier.
- Per-tier **count badge** on the label.
- Empty tiers show "Drop shows here".

### 3.4 Board tools panel
- **Tier templates:** save the current tiers (names, colours, order) as a named template (max 20), apply a template (*replace* or *append* mode), delete templates.
- **Background:** theme default, presets, or custom colour.
- **Random anime:** pick a random show from Unranked or the whole list, "Pick another", jump to it.
- **Recent activity:** recently added and recently ranked shows.
- **Auto-fill from my scores:** places shows into tiers from their MAL score (unscored stay unranked) — undoable.
- **Move all back to unranked** — undoable.
- **Clear list** — confirmation + undoable.

### 3.5 Display options
Show titles on/off; show my MAL score on cards on/off (per list, remembered); **density** Compact / Normal / Comfy; **Fullscreen** (native, with a fixed-overlay fallback for iPhone); board background.

### 3.6 Undo / redo
Per-list, 100 steps, Ctrl/⌘+Z, Shift+Z or Ctrl+Y, and Undo/Redo buttons. Covers every board action including bulk moves, tournament apply, templates. Switching lists keeps each list's own history.

### 3.7 Unranked pool
Search box (`/`), sorted by import order, wraps cards, shows empty state, accepts drops, supports "Unranked (n)" heading and random pick.

### 3.8 Cards
Fixed 225:320 cover ratio, rounded, lift on hover (not on touch), title overlay (3-line clamp, hideable), MAL status badge (subtle), MAL score pill (optional), **elegant missing-cover fallback** (gradient with title), selected state, dragging state, focus ring, `aria-label`s. Tapping a card (not dragging) opens **Details** with quick tier buttons.

### 3.9 Performance
Memoised rows/cards; 3000-show lists load ≈1 s and move on keystroke ≈0.3 s; lazy-loaded heavy views.

---
## 4. Lists (My Lists)

- **Multiple independent lists** (max 50): create (optional name; starts with default tiers), rename + description, **duplicate**, **delete** (confirmation; tombstoned so sync doesn't resurrect it), **switch** (header chip, selector in the editor, My Lists), open in editor.
- Each list card: title, counts ("400 anime · 320 ranked · 80 unranked"), last edited, "Open" pill for the active one, mini preview of top covers.
- **Export one list / export all** as JSON; **Import JSON** (single list or whole workspace) with strict validation, preview of what it contains, restores as *new* lists (never overwrites).
- **Backups:**
  - Account snapshots: automatic rolling backups (kept 10; taken every 30 min on save, and immediately before a save that would drop more than half the items), listed with date and counts; **Restore as new lists…**; **Back up now** (works on what the account holds).
  - Local snapshots on this device with the same restore flow.
  - **Recovery banner** when stored data looks lost or unreadable, offering the newest snapshot; unreadable data is downloadable (`unreadable-*.json`) instead of being discarded.
- Storage-quota/blocked-storage warning bar.

---
## 5. Library, search and filters

- **Library** shows every anime in the active list as a grid with: checkbox, MAL score, tier tag (coloured; "Unranked"), **Details** button.
- **Search** by title, alternate title or MAL id (`#1234`).
- **Filters:** score (Any / N+ / Unscored), MAL status, genre, release year, tier (incl. Unranked), ranked/unranked; active filters shown as removable chips; **Clear all filters**; result count ("400 of 400 anime match").
- **Sort:** title A–Z, score, year, recently added, recently ranked, popularity (MAL members or AniList popularity, whichever the list has more of).
- **Fetch missing details** button loads genres/year/format/studio/alt titles for shows lacking them (batched, rate-limited, with progress).
- **Bulk actions:** select all visible, invert selection, deselect all, "n selected", **Move to tier…** (choose a tier), **Return to unranked**, **Remove from list** (confirmation listing the titles). All undoable.
- Opened with a pre-set filter when you click a statistic.

---
## 6. MyAnimeList control (logged-in users)

- In the details panel and anywhere statuses are shown: change **status** — Watching, Completed, On-Hold, Dropped, **Plan to Watch** — and **score** 0–10.
- Writes to the user's real MAL list through `POST /api/mallist` (server uses the user's own OAuth token; automatic token refresh; one retry on 401).
- UI is optimistic and **rolls back with an error message** if MAL refuses.
- Adding a show to Unranked sets **Plan to Watch** on MAL.
- **Plan to Watch is a first-class category**: shown in status pills, filters, statistics and imports.
- Not logged in: editing controls explain that login is needed.

---
## 7. Statistics dashboard

Scope switch **This tier list / All my lists (n)** with a list selector. Empty states per list. Every figure carries a short explanation; observations appear only with enough data (≥5 ranked shows, ≥2 tiers).

1. **Collection overview** tiles: total, ranked (with %), unranked, average MAL score (with "n of m scored").
2. **Watching status** donut + legend (counts and %).
3. **Ranking distribution:** anime per tier (bars in tier colours), share of ranked, **average score per tier**, most/least populated tiers (ties reported as ties), score **histogram** per list.
4. **Genres, formats, decades/years, studios** (from fetched metadata; says how many shows have metadata).
5. **Insights** (descriptive only): shows ranked **higher/lower than their score suggests**, genres in the upper vs lower third of tiers, average score of top vs bottom third, release decades with average tier position.
6. **All lists** mode combines only list-independent numbers (each show counted once).
- Clicking a bar/tier/genre/status jumps to the Library with that filter applied.
- Charts are accessible SVG/HTML with text equivalents; verified up to 5000 shows on desktop and 390 px.

---
## 8. Anime details panel

Full-screen on mobile, centred dialog on desktop, opened from any card/list. Contains: cover, title + alternate titles, **facts** (format, episodes, status, season/year, studio, source, duration, MAL score/rank/members, AniList score), genres & themes chips, **synopsis**, **relations** (sequels, prequels, side stories — click to open), external links (MAL, AniList), **placement buttons** (each tier + Unranked, highlighting current), **Add to my list**, **Add to watchlist**, MAL status/score editing (§6), "Back"/trail navigation between related shows, loading/error/retry states, data shown with source labels and never invented.

---
## 9. "For you" — personalised recommendations

Rule-based and explainable (no hidden AI):
- **Affinity per show** from its tier position (top tier +1 → bottom −0.5) averaged with its score, with small bonuses/penalties by status.
- **Seeds:** up to 30 best-liked shows; recommendations from AniList relations (sequel/prequel/side stories) and "users who liked this also liked" data.
- **Taste profile:** favourite genres and themes weighted by affinity.
- **Candidate score** = relation points + fan points + genre share + theme share + community score adjustment; sequels capped at 60% so variety remains; shows already in any list are excluded; dismissed ones stay hidden.
- Every card shows **"Why this was picked"** reasons (e.g. "Sequel to X (in your S tier)", "AniList users recommend it to fans of Y", "Your favourite genres: …", MAL/AniList score).
- Actions: **Add as Plan to Watch**, **Add to watchlist**, **Details**, **Not interested** (dismiss, restorable), "Hide for now".
- Loading, error and empty states; works per active list.

---
## 10. Seasonal tracker

- Browse **Winter/Spring/Summer/Fall of any year**, **← Previous / Next →, Current season**, season/year selector.
- Sections/filters: airing/upcoming/finished (release status pills with text, not colour only), format, genre, sort.
- Each card: cover, title, format, episodes, studio, score, synopsis snippet, status pill; shows already in your list are marked.
- Actions: **Add to my list** (Plan to Watch), **Add to watchlist**, **Details**.
- **Watchlist** tab: saved-for-later shows (max 500), removable, synced.
- **Load more / Refresh / Try again**, cached per season, handles network failures.

---
## 11. Play (three optional modes)

Hosted in a **Play** tab, lazy-loaded, with a note that nothing changes until the user applies it. Each mode respects the **active list** and can switch lists.

### 11.1 Tournament (head-to-head ranking)
- **Setup:** choose scope (e.g. unranked only / everything / a tier) and a maximum number of shows.
- **Duel:** two covers; pick with click, ←/→, **tie** (↓ or button), **Skip**.
- **Algorithm:** Elo, start 1500, K=32; win 1 / loss 0 / tie 0.5 / skip no change. Pairing prefers the **least-compared** shows with the **closest ratings**, never repeats a pair, widens the search if needed. Target ≈ n·log2(n) comparisons.
- **Progress** bar ("8 of about 213 choices · 1 skipped"), **Undo last choice**, **Discard tournament**, **Stop and resume** (state saved on this device per list).
- **Review before apply:** suggested ranking list with low-confidence warnings, choose **spread across tiers** (even or pyramid shape) and which unlocked tiers to fill; locked tiers untouched.
- **Apply** is one undoable board action (`applyRanking`); never auto-applied.

### 11.2 Anime Wrapped
- Per list; **Calendar year** (pre-set to the current/last year) or **Custom dates**.
- Uses **only real recorded history** (`list.activity` + `addedAt`). Shows a **coverage note** ("Recording for this list began on …; earlier activity isn't included") and counts of undated shows; if the range has no data, says so instead of inventing numbers.
- Panels: added / ranked / moves counts, **activity by month**, tier usage, busiest day, **highest scores**, **genres and decades**, most-populated tier now.
- **Save as image:** 1080×1350 PNG (hero, stats, top covers) for personal use, generated in-browser (covers via `/api/img`), with progress.

### 11.3 Swipe discovery
- **Discover / Seasons-style deck** of AniList titles filtered by **genre, year, format, minimum MAL score** (min-score needs `MAL_CLIENT_ID`; checked per card).
- **Excludes anime already in your collection** by default (toggle to include).
- Card: cover, title, year/format/episodes, genres, studio, synopsis, MAL score.
- **Swipe right / ♥ Add to list** (→ Unranked, Plan to Watch), **swipe left / ✕ Skip**, **Details**, **Undo last swipe**; drag gesture (90 px threshold) with ADD/SKIP stamps, plus buttons and keys (←/→, Enter, Z/Backspace).
- **Skipped tab**: all skipped shows with **Bring back**; stored on this device.
- Pagination, network-failure and empty states with retry.

---
## 12. Export

- **PNG export** dialog: show titles, show MAL scores, show username (when known), include unranked shows, layout *Compact / Normal*; renders the board to a canvas (covers proxied through `/api/img`), progress messages, downloads `<list>.png`; disabled when the list is empty.
- **JSON export** of one list / all lists (see §4), complete and re-importable (includes activity).

---
## 13. Accounts and sync

### 13.1 Login
- "Log in with MyAnimeList": OAuth2 authorization-code flow with **PKCE** (MAL supports only `plain`) and a random `state` stored in a 10-minute cookie.
- Callback exchanges the code (server-side, with the client secret), reads the profile, sets:
  - `session`: signed (HMAC-SHA256) payload {id, name, picture, exp 30 d}, `HttpOnly; Secure; SameSite=Lax`.
  - `mal_tok`: signed {access, refresh, exp}, same flags, separate cookie.
- `/api/me` returns `{id, name}` only; `/api/logout` clears both cookies.
- If the login function isn't deployed the Login button explains that instead of failing silently.

### 13.2 Sync
- Local copy always written first (`localStorage`, key `mal-tierlist-workspace-v2`); account owner switching keeps separate local workspaces.
- On login: load `GET /api/tierlist` → `{rev, workspace}`; if both local and remote exist they are **merged** (`mergeWorkspaces`: per-list newest wins, tombstones honoured, templates/watchlist/dismissed union).
- Saves: debounced `PUT /api/tierlist {baseRev, workspace}`; server does a **conditional write** (ETag / R2 precondition / Redis compare-and-set) so concurrent devices can't overwrite each other; stale `baseRev` → **409 with the current copy**, client merges and retries.
- **Sync badge** states: *Saved on this device* (logged out), *Unsaved changes…*, *Saving…*, *Saved to your account*, *Loaded from your account*, *Offline — kept on this device, will sync when back online*, *Couldn't save (reason) — kept on this device and retried*, *Logged out*, *Couldn't merge — export a backup*.
- It never shows "Saved to your account" before the server confirms; failures never discard local data.

### 13.3 API surface
`/api/login`, `/api/callback`, `/api/logout`, `/api/me`, `/api/tierlist` (GET/PUT), `/api/tierlist/backups` (GET list, GET ?id, POST "back up now"), `/api/mal` (public list import), `/api/anime` (MAL details), `/api/img` (cover relay), `/api/mallist` (POST status/score).

---
## 14. Security requirements
- Secrets (`MAL_CLIENT_SECRET`, `SESSION_SECRET`) only on the server; never in `VITE_*` or any client bundle; tokens only in HttpOnly cookies.
- **Cross-site protection** on every state-changing endpoint: `Origin` must equal the site, else `Sec-Fetch-Site` must be same-origin/none.
- Server-side validation: MAL id digits only (≤8), status whitelist, integer score 0–10, strict workspace schema, size cap (413), JSON parse errors (400), per-account storage keys (`mal-<id>`), backups keyed per account.
- `/api/img`: https only, host allow-list (`cdn.myanimelist.net`, `s4.anilist.co`), no port/credentials, `redirect: error`, image content-types only, 3 MB cap, 8 s timeout.
- Headers: `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, strict **CSP** (`default-src 'self'`, scripts self only, styles self + Google Fonts, images https/data/blob, connect self + `graphql.anilist.co`, `frame-ancestors 'none'`).
- Errors never include secrets or stack traces; logout clears all auth cookies.
- Production dependencies with zero known vulnerabilities.

---
## 15. User interface and design

### 15.1 Visual language ("midnight ink")
Modern, premium, clean, anime-flavoured without being childish. **Dark-first**, light theme via `prefers-color-scheme`. Violet→pink brand gradient used sparingly (logo, primary buttons, stat numbers, active nav marker). Fonts: Bricolage Grotesque (headings) + Inter (body). One stylesheet with tokens for colour, radius, shadow, spacing, motion. Glossy tier labels, soft borders, subtle blur on overlays, fast 120–200 ms transitions, **reduced-motion respected**.

### 15.2 Layout and navigation
- **Desktop:** left rail with icon + label for **Editor, Library, Statistics, For you, Seasonal, Play, My Lists**, the **active list chip** (opens My Lists) and **Shortcuts**; top bar with brand, sync badge, login/logout (+ "Logged in as"), "Show titles" and "Show my MAL score" toggles; content area to the right.
- **Mobile (<860 px):** compact header; **bottom tab bar** with all seven sections; board rows stack with tier tools below each row; toast above the tab bar; info panel full-screen.
- Current location always marked (`aria-current`), active list always visible.

### 15.3 Components
Buttons (default/primary/danger/link), segmented control, inputs/selects/textarea, checkboxes, pills/tags/chips, panels, disclosure panels (Import, Board tools), toasts (status line with dismiss, `role=status|alert`), native `<dialog>` modals (focus trap, Esc, focus returns to opener), confirmation dialog, empty/error/loading states everywhere (retry buttons).

### 15.4 Editor page order
Import panel → list selector + Manage lists + Undo/Redo → toolbar (+ Add tier, Auto-fill from scores, Unrank all, **Export PNG**) → Board tools → hint → counts + density + Fullscreen → board → Unranked pool.

### 15.5 Responsive and touch
No horizontal overflow from 320 px up; touch targets ≥44 px on coarse pointers; no hover-only functions; tap-to-move as the primary touch interaction; no accidental swipe navigation.

### 15.6 Accessibility
Semantic landmarks (`header`, `nav`, `main`), labelled controls, visible focus ring, full keyboard operation (shortcut table in the dialog), status never by colour alone (text pills, ticks), contrast-checked tokens, alt/aria text on covers, accessible dialogs, SR-only labels, live regions for toasts and sync.

---
## 16. Keyboard shortcuts (reference)
Ctrl/⌘+Z undo · Ctrl/⌘+Shift+Z or Ctrl+Y redo · `/` search · Esc deselect/close · Enter/Space open details or place selected · arrows move focus · Shift+arrows move show · 1–9 send to tier · 0/Backspace to unranked · `?` shortcuts · Tournament: ←/→ pick, ↓ tie, S skip · Swipe: ←/→, Enter, Z. Shortcuts are disabled while typing in a field or when a dialog is open.

---
## 17. Deployment

**The project is deployed on Vercel with Supabase. Do not configure Netlify.** The other columns are kept only for reference. Set `MAL_CLIENT_ID`, `MAL_CLIENT_SECRET`, `SESSION_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` in Vercel → Settings → Environment Variables and redeploy. See `SUPABASE_SETUP.md`.

| | Netlify (unused) | Cloudflare Pages (unused) | **Vercel (USED)** |
| --- | --- | --- | --- |
| Entry points | `netlify/functions/*.mjs` | `functions/api/*.js` | `api/*.js` |
| Storage | Netlify Blobs | R2 bucket bound as `TIERLISTS` | **Supabase** (`SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY`); Upstash Redis also supported |
| Config | `netlify.toml` (Node 22, `dist`) | `wrangler.toml` (`nodejs_compat`), `public/_headers` | `vercel.json` (Vite, `dist`, headers) |
| Deploy | `npx netlify-cli deploy --prod --build` | `npm run cf:deploy` | import repo / `npx vercel --prod` |

- Handlers are shared; adapters inject env and storage. Storage layer exposes one API (`get`, `getWithMetadata`, `setJSON` with `onlyIfNew`/`onlyIfMatch`, `delete`, `list`) implemented for Blobs, R2 and Redis (atomic Lua compare-and-set using `sha1` etags).
- Missing storage → `/api/tierlist` answers a clear **503** and the app keeps working locally.
- **Environment variables (server only):** `MAL_CLIENT_ID`, `MAL_CLIENT_SECRET`, `SESSION_SECRET`.
- **MAL API app:** type *web*, redirect URL `https://YOUR-DOMAIN/api/callback` (exact), non-commercial/hobbyist.
- Scripts: `npm run dev`, `npm run build`, `npm test`, `npm run cf:dev`, `npm run cf:deploy`.

---
## 18. Testing requirements
- **Unit:** reducers (tier state, store, undo/redo), schema sanitising/migrations, import/export, merge, snapshots, filters, stats, insights, recommendations, tournament/Elo and `applyRanking`, wrapped, swipe/browse, activity diff.
- **API:** every function (auth flow & cookies, tamper-proof sessions, cross-site refusal, `/api/mallist` validation and MAL failure reporting, `/api/img` limits, tierlist conflicts/races/backups/size/isolation, storage adapters incl. fake R2 and fake Redis, 503 when unconfigured).
- **Browser (Playwright):** drag/tap/undo/persistence, 3000-show performance, stats at 400/5000 shows (desktop + 390 px), seasonal navigation with mocked AniList, tournament resume/review/apply, swipe drag/undo/skipped, Wrapped PNG download, failed-network sync badge states, keyboard focus and dialogs, CSP violations, overflow at multiple viewports, accessibility scan.
- ≈233 automated tests; every claim of "works" must be backed by a run, and untestable items (real MAL login, live deployments) stated as such.

---
## 19. Known limitations (to design around)
Activity history exists only from when tracking started; sync conflicts keep one whole list (not per-show merge); tournament and skipped-swipe progress are device-local; the min-MAL-score swipe filter needs `MAL_CLIENT_ID`; MAL tokens are in a signed (not encrypted) HttpOnly cookie; free Upstash tier limits request size (~1 MB); cover art depends on AniList/MAL CDNs.

---
## 20. Build order that worked
0 Audit/plan → 1 Multiple lists + backups + safe sync → 2 Advanced ranking/organisation → 3 Statistics → 4 Details, recommendations, seasonal → 5 Tournament, Wrapped, swipe → 6 UI/UX refinement → 7 Security, tests, deployment → full visual redesign → Cloudflare and Vercel adapters. Working rules: token-economical, one phase at a time, no secrets committed, never replace production credentials, push to `main` when finished, pull requests only on request.
