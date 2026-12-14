# Supabase setup

1. Create a project at supabase.com, open **SQL Editor** and run:

```sql
create table if not exists public.kv (
  name  text  not null,
  key   text  not null,
  value jsonb not null,
  etag  text  not null,
  updated_at timestamptz not null default now(),
  primary key (name, key)
);
alter table public.kv enable row level security;  -- no policies: only the service role can access it
revoke all on public.kv from anon, authenticated;
create index if not exists kv_name_key_prefix on public.kv (name, key text_pattern_ops);
```

2. In Vercel → Project → Settings → Environment Variables add `SUPABASE_URL` and
   `SUPABASE_SERVICE_ROLE_KEY` (Project Settings → API, the **service_role** key), then redeploy.
   Never give that key a `VITE_` prefix or commit it.
