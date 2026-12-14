# Supabase integration (account storage)

> **Deployment target: Vercel (not Netlify).** The site is deployed on Vercel, with **Supabase** as the account database. Netlify and Cloudflare Pages support exists in the code as unused alternatives; ignore them unless you move hosts.


The app saves each logged-in user's tier lists and backups on the server. With Supabase configured, they are stored in a Postgres table. The integration is already in the code (`supabaseStore` in `netlify/lib/storage.mjs`); it talks to Supabase's REST API with `fetch`, so **no extra npm package is needed**. It works on Netlify, Cloudflare Pages and Vercel alike, because it is chosen purely by environment variables.

Storage priority at runtime: Cloudflare R2 binding → **Supabase** (if `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` are set) → Upstash Redis → Netlify Blobs.

## 1. Create the project
1. https://supabase.com → New project (pick a region near your host; keep the database password somewhere safe).
2. Open **SQL Editor → New query**, paste and run:

```sql
-- one generic key/value table; the app stores each account's workspace and backups as JSON
create table if not exists public.kv (
  name  text  not null,            -- "tierlists" or "tierlist-backups"
  key   text  not null,            -- "mal-<MAL user id>" or "<userId>/<timestamp>_<lists>_<items>"
  value jsonb not null,            -- the document (validated by the server before it is written)
  etag  text  not null,            -- changes on every write; used for compare-and-set
  updated_at timestamptz not null default now(),
  primary key (name, key)
);

-- Lock the table down: RLS on and NO policies = the public anon key can read/write nothing.
-- Only the server, using the service-role key (which bypasses RLS), can access it.
alter table public.kv enable row level security;
revoke all on public.kv from anon, authenticated;

create index if not exists kv_name_key_prefix on public.kv (name, key text_pattern_ops);
```

## 2. Environment variables (server-side only)
Get them from **Project Settings → API**:

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | Project URL, e.g. `https://abcdxyz.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | the **service_role** secret key (NOT the anon key) |

Add them next to the existing `MAL_CLIENT_ID`, `MAL_CLIENT_SECRET`, `SESSION_SECRET`:
- **Vercel (your host):** Project → Settings → Environment Variables (Production + Preview), then redeploy. (The Supabase integration in the Vercel Marketplace can add them for you; if it names the key differently, copy it into `SUPABASE_SERVICE_ROLE_KEY`.)
- *Netlify (not used):* Site configuration → Environment variables → scope *Functions*.
- *Cloudflare Pages (not used):* `npx wrangler pages secret put SUPABASE_URL --project-name anime-tier-list` and the same for `SUPABASE_SERVICE_ROLE_KEY` (the R2 binding is then not needed).

**Never** put the service-role key in a `VITE_` variable, in frontend code or in git: it bypasses all row-level security. It is only ever read by the serverless functions. The browser never talks to Supabase directly; users are authenticated by the app's own signed MAL login cookie, and every key is derived from that cookie (`mal-<id>`), never from the request.

## 4. How it behaves
- **Load:** `GET /api/tierlist` reads one row; 404 when the account has nothing saved yet.
- **Save:** a conditional `PATCH … where etag = <expected>` (first save is an `INSERT` that hits the primary key). If another device saved first, no row matches, the server answers **409 with the current copy**, and the browser merges and retries, so saves from two devices can never silently overwrite each other.
- **Backups:** the same table, `name = 'tierlist-backups'`; the newest 10 per account are kept.
- If the variables are missing the endpoint answers a clear **503** and the app keeps working from the device; the sync badge never says "Saved to your account" until the server confirms.

## 5. Verify
1. Redeploy after setting the variables.
2. Log in with MyAnimeList, move a show, and wait for the badge to say **Saved to your account**.
3. In Supabase → **Table Editor → kv** you should see a row `tierlists / mal-<your id>`.
4. Reload on another browser: the same lists load.
5. In **Authentication → Policies**, `kv` should show *RLS enabled* with no policies (that is correct).

## 6. Limits and notes
- Requests go through PostgREST; a workspace is capped at 6 MB by the app (the free Supabase API limit is far higher).
- The free tier pauses projects after a week of inactivity; the first request after a pause can be slow or fail until you restore the project in the dashboard.
- Back up the database from the Supabase dashboard as usual; the app's own rolling snapshots and JSON export remain available.
