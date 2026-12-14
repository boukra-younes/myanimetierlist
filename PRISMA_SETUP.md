# Setting up a Prisma database (account storage)

Instruction file for whoever rebuilds the project (see `PROJECT_SPEC.md`). The app stores each logged-in user's tier lists and backups server-side. The original build used Netlify Blobs / R2 / Upstash Redis behind one small storage API. **In the rebuild, use a SQL database through Prisma instead** (Postgres recommended), and keep the exact behaviour below. Never put `DATABASE_URL` in frontend code or in a `VITE_` variable.

## 1. What must be stored
Only two things, both per MAL account (`userId` = the MAL numeric id from the login session):

1. **The workspace** (all lists, templates, watchlist, dismissed): one JSON document plus a revision counter.
2. **Backups**: up to 10 rolling snapshots of the previous workspace per account, with their counts.

Keep the workspace as a **JSON column** (the shape is defined and validated in `shared/schema.js`, up to 6 MB). Do not normalise lists/items into tables; the whole document is validated, merged and saved as one unit.

## 2. Install and initialise
```bash
npm install prisma --save-dev
npm install @prisma/client
npx prisma init --datasource-provider postgresql     # creates prisma/schema.prisma and .env
```
Use a hosted Postgres that works with serverless: **Prisma Postgres**, **Neon** or **Supabase** (Vercel: Project → Storage → Create → Prisma Postgres/Neon, which injects `DATABASE_URL`). Use the *pooled* connection string for the app and, if the provider has one, a *direct* URL for migrations.

## 3. `prisma/schema.prisma`
```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider  = "postgresql"
  url       = env("DATABASE_URL")        // pooled connection (serverless)
  directUrl = env("DIRECT_URL")          // optional: direct connection for migrations
}

model Workspace {
  userId        String   @id             // MAL user id, e.g. "mal-123456"
  rev           Int      @default(0)     // incremented on every save (optimistic concurrency)
  data          Json                     // the whole workspace document (schema v2)
  lastSnapshotAt BigInt?                 // ms timestamp of the last backup
  savedAt       DateTime @updatedAt
}

model Backup {
  id        String   @id @default(cuid())
  userId    String
  takenAt   BigInt                       // ms timestamp, zero-padded string ids are derived from it
  lists     Int
  items     Int
  data      Json                         // the workspace as it was before being overwritten
  createdAt DateTime @default(now())

  @@index([userId, takenAt])
}
```
Create the tables:
```bash
npx prisma migrate dev --name init          # local, creates the migration
npx prisma migrate deploy                   # production (run in the build or by hand)
npx prisma generate
```
Add to `package.json`: `"postinstall": "prisma generate"` and, for hosts that build on deploy, `"build": "prisma generate && prisma migrate deploy && vite build"`.

## 4. Client singleton (`server/prisma.js`)
```js
import { PrismaClient } from "@prisma/client";
const g = globalThis;
export const prisma = g.__prisma ?? (g.__prisma = new PrismaClient());   // reuse across warm serverless calls
```

## 5. Required behaviour (port of the old storage API)

**Load** `GET /api/tierlist` → `findUnique({ where: { userId } })`; 404 `{error:"nothing saved yet"}` when missing; else `{ rev, workspace: data, savedAt }`.

**Save** `PUT /api/tierlist { baseRev, workspace }` — after the login check, cross-site check, 6 MB size check and strict `sanitizeWorkspace(..., {strict:true})`:
```js
// first save
if (baseRev === 0) {
  try { await prisma.workspace.create({ data: { userId, rev: 1, data: ws } }); return { ok: true, rev: 1 }; }
  catch (e) { if (e.code === "P2002") → conflict }          // someone created it first
}
// later saves: compare-and-set, never a blind overwrite
const r = await prisma.workspace.updateMany({
  where: { userId, rev: baseRev },
  data:  { rev: baseRev + 1, data: ws },
});
if (r.count === 0) → respond 409 { error: "conflict", rev: currentRev, workspace: current }   // client merges and retries
return { ok: true, rev: baseRev + 1 };
```
Do the snapshot (below) and the update in one `prisma.$transaction([...])` so a backup is never lost or taken without the save.

**Backups**
- Take a snapshot of the *current* stored workspace before overwriting when: no snapshot in the last 30 minutes, **or** the new workspace has less than half of the old item count (and the old had ≥10), **or** the user pressed "Back up now" (`POST /api/tierlist/backups`).
- After inserting, delete all but the newest **10** backups for that user.
- `GET /api/tierlist/backups` → `[{ id: String(takenAt).padStart(15,"0"), at: ISO, lists, items }]` newest first; `GET ?id=` → `{ workspace }`; the restore flow in the UI creates *new* lists, never overwrites.

**Legacy single-list documents:** if you migrate data from the old stores, write it once as `rev: 1` after running it through `migrateAny` in `shared/schema.js`.

## 6. Rules to keep
- Every query is filtered by `userId` taken from the **signed session cookie**, never from the request body or URL.
- Validate the whole workspace server-side before writing (same `shared/schema.js` code the browser uses); reject > 6 MB with 413.
- Local-first stays: the browser keeps a localStorage copy; if the database is unavailable or `DATABASE_URL` is missing, `/api/tierlist` returns a clear **503** (`"Saving to your account isn't set up on this site yet"`) and the app keeps working from the device; the sync badge must never say "Saved to your account" until the response is OK.
- Never log workspace contents or secrets; errors returned to the client are short messages only.
- Never commit `.env`; add `DATABASE_URL` (and `DIRECT_URL`) to the host's environment variables (Production and Preview), plus the existing `MAL_CLIENT_ID`, `MAL_CLIENT_SECRET`, `SESSION_SECRET`.

## 7. Tests to write
Use a throwaway Postgres (or SQLite with a test schema) and cover: first save creates rev 1; stale `baseRev` → 409 with the current copy; **two concurrent saves from the same revision → exactly one wins**; snapshot taken after 30 min and on a >50 % drop; only 10 backups kept; users cannot read each other's data; oversize body → 413; missing `DATABASE_URL` → 503; restore returns the exact snapshot.

## 8. Deployment checklist
1. Create the database and copy `DATABASE_URL` (pooled) and `DIRECT_URL` (direct).
2. Add them as server-side environment variables on the host.
3. Run `npx prisma migrate deploy` once (or let the build do it).
4. Make sure `prisma generate` runs during the build (the `postinstall` script above).
5. Redeploy, log in, change something, and confirm the badge reaches "Saved to your account" and the row appears (`npx prisma studio`).
