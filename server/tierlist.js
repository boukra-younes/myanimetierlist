import { gunzipSync, gzipSync } from 'node:zlib';
import { LIMITS, SchemaError, countItems, validateWorkspace } from '../shared/schema.js';
import { json, sameSite } from './http.js';
import { currentUser } from './session.js';

const KEEP = 10;
const EVERY = 30 * 60 * 1000;
const BACKUP_ID = /^(\d{13})_(\d+)_(\d+)$/;

// Vercel refuses bodies over 4.5 MB in either direction, so large workspaces travel gzipped.
const BIG = 1024 * 1024;
const MAX_BODY = LIMITS.workspaceBytes + 1024; // the workspace plus its {baseRev, workspace} wrapper

function send(request, data, status = 200) {
  const text = JSON.stringify(data);
  if (text.length < BIG || !/\bgzip\b/.test(request.headers.get('accept-encoding') ?? '')) return json(data, status);
  return new Response(gzipSync(text), { status, headers: { 'content-type': 'application/json', 'content-encoding': 'gzip', 'cache-control': 'no-store' } });
}

/** The request text, or null when it is larger than allowed (checked while inflating, so a zip bomb stops early). */
async function readBody(request) {
  const raw = Buffer.from(await request.arrayBuffer());
  if (request.headers.get('content-type') !== 'application/gzip') return raw.length > MAX_BODY ? null : raw.toString();
  try { return gunzipSync(raw, { maxOutputLength: MAX_BODY }).toString(); }
  catch (error) { if (error.code === 'ERR_BUFFER_TOO_LARGE') return null; return ''; }
}

const stamp = (ws, now) => `${now}_${Object.keys(ws.lists).length}_${countItems(ws)}`;

async function backup(store, user, ws, now) {
  await store.set(`${user}/${stamp(ws, now)}`, ws);
  for (const old of (await store.list(`${user}/`)).slice(KEEP)) await store.delete(old);
}

async function backupIfDue(store, user, current, next, now) {
  const drop = countItems(next) < countItems(current) / 2;
  const [newest] = await store.list(`${user}/`);
  if (drop || !newest || now - Number(newest.split('/')[1].slice(0, 13)) >= EVERY) await backup(store, user, current, now);
}

/** Shared guard: returns {user, key} or a Response. */
function guard(request, env, stores) {
  const session = currentUser(request, env);
  if (!session) return json({ error: 'not logged in' }, 401);
  if (!stores) return json({ error: 'account storage is not configured' }, 503);
  if (request.method !== 'GET' && !sameSite(request)) return json({ error: 'cross-site request refused' }, 403);
  return { key: `mal-${session.id}` };
}

export async function tierlist(request, env, stores, now = Date.now()) {
  const g = guard(request, env, stores);
  if (g instanceof Response) return g;
  try {
    const current = await stores.lists.get(g.key);
    if (request.method === 'GET') return current ? send(request, current.value) : json({ error: 'nothing saved yet' }, 404);
    if (request.method !== 'PUT') return json({ error: 'method not allowed' }, 405);

    const text = await readBody(request);
    if (text === null) return json({ error: 'too large' }, 413);
    let body;
    try { body = JSON.parse(text); } catch { return json({ error: 'invalid JSON' }, 400); }
    // A page loaded before an upgrade must never overwrite newer data.
    if (current && body?.workspace?.version !== 2) return json({ error: 'reload the page' }, 409);
    validateWorkspace(body?.workspace);
    if (Buffer.byteLength(JSON.stringify(body.workspace)) > LIMITS.workspaceBytes) return json({ error: 'too large' }, 413);

    const rev = current?.value.rev ?? 0;
    if (body.baseRev !== rev) return send(request, current?.value ?? { rev: 0, workspace: null }, 409);
    if (current) await backupIfDue(stores.backups, g.key, current.value.workspace, body.workspace, now);
    const ok = await stores.lists.set(g.key, { rev: rev + 1, workspace: body.workspace }, current ? { onlyIfMatch: current.etag } : { onlyIfNew: true });
    if (!ok) return send(request, (await stores.lists.get(g.key))?.value ?? { rev: 0, workspace: null }, 409);
    return json({ rev: rev + 1 });
  } catch (error) {
    if (error instanceof SchemaError) return json({ error: error.message }, 400);
    console.error(error.message);
    return json({ error: 'storage unavailable' }, 502);
  }
}

export async function backups(request, env, stores, now = Date.now()) {
  const g = guard(request, env, stores);
  if (g instanceof Response) return g;
  try {
    if (request.method === 'POST') {
      const current = await stores.lists.get(g.key);
      if (!current) return json({ error: 'nothing saved yet' }, 404);
      await backup(stores.backups, g.key, current.value.workspace, now);
      return json({ ok: true });
    }
    if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405);
    const id = new URL(request.url).searchParams.get('id');
    if (id) {
      if (!BACKUP_ID.test(id)) return json({ error: 'invalid id' }, 400);
      const found = await stores.backups.get(`${g.key}/${id}`);
      return found ? send(request, { workspace: found.value }) : json({ error: 'not found' }, 404);
    }
    const list = (await stores.backups.list(`${g.key}/`)).map((k) => {
      const [name, at, lists, items] = k.split('/')[1].match(BACKUP_ID);
      return { id: name, at: Number(at), lists: Number(lists), items: Number(items) };
    });
    return json({ backups: list });
  } catch (error) {
    console.error(error.message);
    return json({ error: 'storage unavailable' }, 502);
  }
}
