# Anime Tier List — complete project brief

> **Deployment target: Vercel (not Netlify).** The site is deployed on Vercel, with **Supabase** as the account database. Netlify and Cloudflare Pages support exists in the code as unused alternatives; ignore them unless you move hosts.


A prompt-ready specification for rebuilding the project from scratch. Everything below was requested over the course of the project; nothing here is invented.

## 1. What it is
A personal **anime tier-list web app** for MyAnimeList (MAL) users. You import your MAL list (or an export file, or an example), drag anime covers into ranked tiers (S/A/B/C/D/F by default, fully editable), and manage, analyse, discover and export your rankings. It is **single-user and anime-only**.

**Explicitly out of scope:** social features, community pages, public profiles, sharing/following other users, other-user accounts, manga. (These were built early on and then removed on purpose.)

## 2. Tech stack
- React 18 + Vite 5, plain JS (no TypeScript), tests with Vitest 2.
- Serverless backend as thin request handlers (`Request` → `Response`), **deployed on Vercel** (`api/*.js`) with **Supabase** (Postgres via REST) for account storage. Netlify/Cloudflare adapters exist but are not used.
- Data sources: **AniList GraphQL** (called from the browser, rate-limited, cached in IndexedDB) and the **MAL API** (server-side, needs `MAL_CLIENT_ID`).
- Persistence: localStorage always; remote account storage when logged in.
- Keep dependencies minimal (react, react-dom, @netlify/blobs only at runtime).

## 3. Core functionality

### 3.1 Importing
- Import from a MAL username, from an export file (JSON/XML), or load an example list.
- Imported shows start in the unranked pool, carry cover, MAL status and score.
- Importing validates input and never silently destroys existing data.

### 3.2 The tier board (the visual centerpiece)
- Drag-and-drop cards into tiers and between tiers, with a clear drop indicator (before/after a card, end-of-row marker).
- Tap-to-select then tap a tier (reliable on touch), keyboard control (arrows to move focus, Shift+arrows to move a show, number keys to send to tier N, 0/Backspace to unrank).
- Tier editor: rename (click the name), add, delete (shows move to unranked or another tier), reorder (▲▼), duplicate, change colour, **lock** a tier, templates (save/apply/append), board background.
- Compact / normal / comfy card density, optional titles, optional MAL score on cards, fullscreen mode (with iPhone fallback).
- Unranked pool with search (`/` shortcut), random pick, "auto-fill tiers from my MAL scores", "move all back to unranked".
- Multi-select and bulk actions (move to tier, return to unranked, remove).
- Undo/redo (Ctrl/⌘+Z, Shift+Z, Y) with a 100-step history per list.
- Cards: consistent cover ratio, elegant missing-cover fallback, readable titles, subtle status badge, score pill, obvious selected state (not colour-only), comfortable touch targets.
- Handles 3000+ shows smoothly.

### 3.3 Controlling MyAnimeList from the app (logged-in users)
- Change a show's **watch status** (Watching, Completed, On-Hold, Dropped, Plan to Watch) and **score** (0–10) and have it written to the user's real MAL list through the server (token refresh handled, errors reported, optimistic UI rolled back on failure).
- When an anime is added to the unranked pool it is put on the user's MAL list as **Plan to Watch**.
- A visible **Plan to Watch** category/status everywhere statuses are shown or filtered.

### 3.4 Multiple lists and data protection
- Unlimited tier lists (create, rename/describe, duplicate, delete with confirmation, switch, reorder) stored in one workspace; each list is fully independent (own tiers, items, history, settings).
- Workspace model: `{version, lists, deleted, templates, watchlist, dismissed}` with versioned **migrations** from earlier single-list data.
- Export/import of one list or everything as JSON with strict validation; export is complete and re-importable.
- **Backups:** automatic rolling snapshots (before large drops, every 30 min), "Back up now", browse and restore, recovery banner if data looks lost; local snapshots too.
- Storage-quota failures are surfaced, never silent.

### 3.5 Search, filtering, library
- Library view of the whole collection: text/MAL-ID search, filters by score, status, genre, year, tier; sorting; "fetch missing details" for genres/year/format/studio.
- Select-all-visible / invert / deselect and bulk operations.

### 3.6 Statistics dashboard
- Collection overview (total, ranked, unranked, average score), watching-status donut, ranking distribution per tier, average score per tier, score histogram, genres, formats, decades/years, studios, tier-vs-score comparison, for one list or all lists.
- Clicking a statistic drills into the Library with that filter.

### 3.7 Anime information, recommendations, seasonal
- Details panel for any show: synopsis, alt titles, facts (format, episodes, status, season, studio, score), genres, relations, links, quick placement buttons (tier / unranked), MAL status/score editing.
- **For you:** personalised recommendations from the user's own ranking/genres with human-readable reasons, dismiss, add-to-pool, watchlist.
- **Seasonal tracker:** browse seasons (prev/next, current), airing/upcoming/finished pills, add to pool or watchlist, shows already in a list marked.

### 3.8 Optional personal features ("Play" tab; all anime-only, nothing changes until the user applies it)
1. **Tournament:** head-to-head choices (←/→ pick, ↓ tie, S skip), Elo ratings (start 1500, K=32, ~n·log2 n comparisons, least-compared/closest pairs, no repeated pair, tie = 0.5, skip = no change), progress bar, undo last choice, stop/resume (device-local), **review before apply**, distribute across unlocked tiers (even or pyramid), applying is a single undoable action; never auto-overwrites.
2. **Anime Wrapped:** per list, by year or custom range; only **real recorded history** (activity events stored from the moment tracking began, `list.activity`, capped at 4000); clear limited-coverage warnings; counts of added/ranked/moves, busiest day, top rated, genres, decades; shareable 1080×1350 PNG for personal use.
3. **Swipe discovery:** filter by genre, year, format, minimum MAL score; excludes anime already in the collection by default; gestures (drag), buttons and keyboard; undo; "Skipped" tab to bring shows back; handles network failure, loading, empty states.

### 3.9 Export
- Export the board as a PNG (titles / scores / username / include-unranked / compact layout options), covers proxied through `/api/img` so canvas export works.

## 4. Accounts, sync and reliability
- **Login with MyAnimeList** using OAuth2 **PKCE** (MAL supports only the `plain` method) with state check; session in a signed HttpOnly/Secure/SameSite=Lax cookie; MAL tokens in a separate signed HttpOnly cookie; logout clears both. No secrets ever reach the frontend.
- Local-first: works fully without logging in, saved on the device.
- Remote sync: optimistic revisions (`baseRev`), ETag/conditional writes so two devices can never silently overwrite each other; conflicts (409) are merged client-side then retried; old-page protection.
- The UI only claims "Saved to your account" after the server confirms; failures show "kept on this device, will retry"; offline detection; a failed remote operation never destroys valid local data.

## 5. Security requirements
- Never expose `MAL_CLIENT_SECRET`, `SESSION_SECRET` or tokens to the browser (no `VITE_` secrets).
- Cross-site protection on every state-changing endpoint (Origin match, else same-origin fetch metadata).
- Server-side validation of all input (ids, scores, statuses), request-size limits (6 MB workspace), per-account storage keys, image proxy limited to the two artwork hosts over https with no redirects and a size cap.
- Security headers and a strict **Content-Security-Policy** (shared `_headers` + `vercel.json`).
- Production dependencies with zero known vulnerabilities.

## 6. Design (the final "midnight ink" interface)
- Modern, premium, clean, anime-oriented without being childish; **dark-first** with a light theme following the system setting; violet→pink brand gradient used sparingly; Bricolage Grotesque headings + Inter body.
- One stylesheet with design tokens (colour, radius, shadow, spacing, motion).
- Layout: left navigation rail on desktop (Editor, Library, Statistics, For you, Seasonal, Play, My Lists + active-list chip + Shortcuts), **bottom tab bar on mobile**, compact top bar with sync status, login and "show titles / show MAL score" toggles.
- Rounded tier rows with glossy colour labels, cards with hover lift, dashed drop targets, subtle fast animations, reduced-motion respected, toasts for feedback, native `<dialog>` modals with focus return.
- Responsive and deliberate on desktop and mobile; no horizontal overflow; touch targets ≥ 44px on coarse pointers.
- Accessibility: semantic HTML, labelled controls, visible focus rings, keyboard operability, non-colour-only status, sufficient contrast, alt text.

## 7. Deployment
| Platform | Entry points | Storage | Config |
| --- | --- | --- | --- |
| Netlify (unused) | `netlify/functions/*.mjs` | Netlify Blobs | `netlify.toml`, Node 22 |
| Cloudflare Pages (unused) | `functions/api/*.js` | R2 bucket `TIERLISTS` | `wrangler.toml` (`nodejs_compat`), `public/_headers` |
| **Vercel (USED)** | `api/*.js` | **Supabase** (`SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY`) | `vercel.json` |

Required environment variables (server-side only): `MAL_CLIENT_ID`, `MAL_CLIENT_SECRET`, `SESSION_SECRET`. MAL API app: type **web**, redirect URL `https://YOUR-DOMAIN/api/callback` (exact match), non-commercial/hobbyist. Routes: `/api/login`, `/callback`, `/logout`, `/me`, `/tierlist`, `/tierlist/backups`, `/mal`, `/anime`, `/img`, `/mallist`. Without storage configured, `/api/tierlist` answers a clear 503 and the app keeps working locally.

## 8. Quality bar
- Automated tests for reducers/state, schema + migrations, import/export, sync merge, backups/snapshots, statistics, recommendations, tournament/Elo, Wrapped, swipe, and every API function (auth, MAL edits, img proxy, tierlist conflicts, storage adapters). Currently 233 passing.
- Browser checks (Playwright): drag/tap/undo/persistence, large lists, mobile overflow, failed-network sync, keyboard, CSP violations.
- Honest reporting: never claim a feature works or a deploy succeeded without testing it; state limits (e.g. things not testable without credentials).

## 9. Working agreements used throughout
- Be economical with tokens; do not add features outside the current phase; do not start the next phase automatically.
- Never replace production credentials; do not commit secrets.
- Push to `main` after finishing a piece of work; create pull requests only when explicitly asked.

## 10. Suggested build order
0. Audit/plan → 1. Multiple lists, backups, safe sync → 2. Advanced ranking/organisation (tier editor, bulk, templates, undo) → 3. Statistics → 4. Info panel, recommendations, seasonal → 5. Tournament, Wrapped, swipe → 6. UI/UX refinement → 7. Security, tests, deployment → then the full visual redesign and multi-platform deployment.
