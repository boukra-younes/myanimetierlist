// One Tier List account, reached by logging in with MyAnimeList, AniList, or either once both are linked.
//
// Store `accounts`:
//   id/mal/<malId>, id/ani/<aniListId>  -> { acct }     which account an identity opens (missing: its own default)
//   acct/<acct>                         -> { mal, ani, malTok, aniTok } or { movedTo }
// An account key is `mal-<id>` or `al-<id>`, after the login it was first made with; saved lists live under it.
import { countItems } from '../shared/schema.js';
import { json, sameSite } from './http.js';
import { cookie, currentUser, readCookie, seal, sign, unseal, verify } from './session.js';

const MONTH = 30 * 24 * 3600;
const YEAR_MS = 360 * 24 * 3600 * 1000;
export const LABEL = { mal: 'MyAnimeList', ani: 'AniList' };
export const defaultAcct = (kind, id) => `${kind === 'mal' ? 'mal' : 'al'}-${id}`;
const originOf = (acct) => (acct.startsWith('mal-') ? 'mal' : 'ani');
const recKey = (acct) => `acct/${acct}`;
const idKey = (kind, id) => `id/${kind}/${id}`;
const other = (kind) => (kind === 'mal' ? 'ani' : 'mal');

async function resolve(store, kind, id) {
  return (await store.get(idKey(kind, id)))?.value?.acct ?? defaultAcct(kind, id);
}
async function record(store, acct) {
  let rec = (await store.get(recKey(acct)))?.value ?? {};
  if (rec.movedTo) { acct = rec.movedTo; rec = (await store.get(recKey(acct)))?.value ?? {}; }
  return { acct, rec };
}

const pub = (who) => who && { id: who.id, name: who.name };
/** The signed session: which account, and the identities linked to it. */
export function sessionFor(acct, rec, exp) {
  const main = rec[originOf(acct)] ?? rec.mal ?? rec.ani ?? {};
  return {
    acct, id: Number(acct.split('-')[1]), name: main.name, ...(main.picture && { picture: main.picture }), exp,
    ...(rec.mal && { mal: pub(rec.mal) }), ...(rec.ani && { ani: pub(rec.ani) }),
  };
}
export const sessionCookie = (session, env) => cookie('session', sign(session, env.SESSION_SECRET), MONTH);
export const malTokCookie = (tok, env) => cookie('mal_tok', sign(tok, env.SESSION_SECRET), MONTH);
/** What the browser is told about the person. */
export function publicUser(s) {
  return {
    id: s.acct.startsWith('mal-') ? s.id : s.acct, name: s.name,
    ...(typeof s.picture === 'string' && s.picture.startsWith('https://') && { picture: s.picture }),
    mal: s.mal ?? null, ani: s.ani ?? null, main: originOf(s.acct),
  };
}

class LinkError extends Error {}

/**
 * Logs in with one identity, or links it to the account already logged in (`link`).
 * identity: {id, name, picture}; tok: MAL tokens {access, refresh, expires} or AniList {token}.
 * Returns {session, cookies} or {error, status}.
 */
export async function establish(request, env, stores, { kind, identity, tok, link = false, now = Date.now() }) {
  const exp = now + MONTH * 1000;
  const store = stores?.accounts;
  if (!store) {
    if (kind !== 'mal' || link) return { error: 'account storage is not configured', status: 503 };
    const session = { acct: defaultAcct('mal', identity.id), id: identity.id, name: identity.name, ...(identity.picture && { picture: identity.picture }), exp, mal: pub(identity) };
    return { session, cookies: [sessionCookie(session, env), malTokCookie({ ...tok, exp }, env)] };
  }
  try {
    let acct;
    let rec;
    const current = link ? currentUser(request, env) : null;
    if (link && !current) throw new LinkError('Log in first, then link the other account.');
    if (current) {
      ({ acct, rec } = await record(store, current.acct));
      if (!rec.mal && current.mal) { // an account from before accounts were stored: its MAL login comes from this device
        rec = { ...rec, mal: current.mal };
        const t = verify(readCookie(request, 'mal_tok'), env.SESSION_SECRET, now);
        if (t) rec.malTok = seal(t, env.SESSION_SECRET);
      }
      if (rec[kind] && rec[kind].id !== identity.id) throw new LinkError(`This account is already linked to the ${LABEL[kind]} user ${rec[kind].name}. Unlink it first.`);
      const theirs = await record(store, await resolve(store, kind, identity.id));
      if (theirs.acct !== acct) {
        const them = theirs.rec[other(kind)];
        if (them && !(rec[other(kind)] && them.id === rec[other(kind)].id)) {
          throw new LinkError(`That ${LABEL[kind]} account is already linked to the ${LABEL[other(kind)]} user ${them.name}.`);
        }
        // Two accounts become one: the one with more saved shows stays, the other is kept as a backup in it.
        const [mine, ours] = await Promise.all([stores.lists.get(acct), stores.lists.get(theirs.acct)]);
        const size = (e) => (e?.value?.workspace ? countItems(e.value.workspace) : 0);
        const [keep, drop, dropped] = size(ours) > size(mine) ? [theirs.acct, acct, mine] : [acct, theirs.acct, ours];
        if (size(dropped) > 0) {
          const ws = dropped.value.workspace;
          await stores.backups.set(`${keep}/${now}_${Object.keys(ws.lists).length}_${countItems(ws)}`, ws);
        }
        rec = { ...theirs.rec, ...rec };
        await store.set(recKey(drop), { movedTo: keep });
        acct = keep;
      }
    } else {
      ({ acct, rec } = await record(store, await resolve(store, kind, identity.id)));
    }
    const sealed = seal(kind === 'mal' ? { ...tok, exp } : { token: tok.token, exp: now + YEAR_MS }, env.SESSION_SECRET);
    rec = { ...rec, [kind]: { id: identity.id, name: identity.name, ...(identity.picture && { picture: identity.picture }) }, [`${kind}Tok`]: sealed };
    await store.set(recKey(acct), rec);
    for (const k of ['mal', 'ani']) {
      if (rec[k] && defaultAcct(k, rec[k].id) !== acct) await store.set(idKey(k, rec[k].id), { acct });
    }
    const session = sessionFor(acct, rec, exp);
    const cookies = [sessionCookie(session, env)];
    const malTok = kind === 'mal' ? { ...tok, exp } : rec.malTok && unseal(rec.malTok, env.SESSION_SECRET, now);
    if (malTok) cookies.push(malTokCookie(malTok, env));
    return { session, cookies };
  } catch (error) {
    if (error instanceof LinkError) return { error: error.message, status: 409 };
    console.error('account storage:', error.message);
    return { error: 'account storage unavailable', status: 502 };
  }
}

/**
 * Brings this device's session up to date with the account (a link made elsewhere, a merge).
 * Returns {session, cookies, rec} where cookies may be empty.
 */
export async function refresh(request, env, stores, user, now = Date.now()) {
  const store = stores?.accounts;
  if (!store) return { session: user, cookies: [], rec: null };
  const { acct, rec } = await record(store, user.acct);
  if (!rec.mal && !rec.ani) return { session: user, cookies: [], rec: null }; // made before accounts were stored
  const session = sessionFor(acct, rec, user.exp);
  const cookies = [];
  const same = (a, b) => JSON.stringify(publicUser(a)) === JSON.stringify(publicUser(b)) && a.acct === b.acct;
  if (!same(session, user)) cookies.push(sessionCookie(session, env));
  if (rec.mal && rec.malTok && !readCookie(request, 'mal_tok')) {
    const t = unseal(rec.malTok, env.SESSION_SECRET, now);
    if (t) cookies.push(malTokCookie(t, env));
  }
  if (!rec.mal && readCookie(request, 'mal_tok')) cookies.push(cookie('mal_tok', '', 0));
  return { session, cookies, rec };
}

export function withCookies(data, status, cookies) {
  const headers = new Headers({ 'content-type': 'application/json', 'cache-control': 'no-store' });
  for (const c of cookies) headers.append('set-cookie', c);
  return new Response(JSON.stringify(data), { status, headers });
}

const ANILIST = 'https://graphql.anilist.co';
/** POST /api/callback {anilist: token, link?}: a token from AniList's browser login. */
export async function anilistLogin(request, env, stores, body, fetchImpl = fetch) {
  if (!env.SESSION_SECRET) return json({ error: 'login is not configured on this server' }, 503);
  if (!sameSite(request)) return json({ error: 'cross-site request refused' }, 403);
  const token = typeof body?.anilist === 'string' && /^[A-Za-z0-9._-]{20,4000}$/.test(body.anilist) ? body.anilist : null;
  if (!token) return json({ error: 'bad token' }, 400);
  let viewer;
  try {
    const res = await fetchImpl(ANILIST, {
      method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ query: '{Viewer{id name avatar{large}}}' }), signal: AbortSignal.timeout(8000),
    });
    if (res.status === 400 || res.status === 401) return json({ error: 'AniList did not accept this login. Try again.' }, 401);
    if (!res.ok) return json({ error: `AniList error ${res.status}` }, 502);
    viewer = (await res.json())?.data?.Viewer;
  } catch {
    return json({ error: 'could not reach AniList' }, 502);
  }
  if (!Number.isInteger(viewer?.id) || viewer.id <= 0) return json({ error: 'AniList did not accept this login. Try again.' }, 401);
  const identity = { id: viewer.id, name: String(viewer.name ?? '').slice(0, 40), picture: /^https:\/\//.test(viewer.avatar?.large ?? '') ? viewer.avatar.large : undefined };
  const done = await establish(request, env, stores, { kind: 'ani', identity, tok: { token }, link: body.link === true });
  if (done.error) return json({ error: done.error }, done.status);
  return withCookies({ ok: true, user: publicUser(done.session) }, 200, done.cookies);
}

/** POST /api/me {unlink: 'mal'|'ani'}: only the login the account was not made with can be taken off. */
export async function unlink(request, env, stores) {
  if (!sameSite(request)) return json({ error: 'cross-site request refused' }, 403);
  const user = currentUser(request, env);
  if (!user) return json({ error: 'not logged in' }, 401);
  const store = stores?.accounts;
  if (!store) return json({ error: 'account storage is not configured' }, 503);
  const body = await request.json().catch(() => null);
  const kind = body?.unlink;
  if (kind !== 'mal' && kind !== 'ani') return json({ error: 'bad request' }, 400);
  try {
    const { acct, rec } = await record(store, user.acct);
    if (originOf(acct) === kind) return json({ error: `This account was made with ${LABEL[kind]}, so that login stays.` }, 400);
    if (rec[kind]) {
      await store.delete(idKey(kind, rec[kind].id));
      const own = defaultAcct(kind, rec[kind].id);
      if ((await store.get(recKey(own)))?.value?.movedTo === acct) await store.delete(recKey(own));
    }
    const next = { ...rec };
    delete next[kind];
    delete next[`${kind}Tok`];
    await store.set(recKey(acct), next);
    const session = sessionFor(acct, next, user.exp);
    const cookies = [sessionCookie(session, env), ...(kind === 'mal' ? [cookie('mal_tok', '', 0)] : [])];
    return withCookies({ ok: true, user: publicUser(session) }, 200, cookies);
  } catch (error) {
    console.error('account storage:', error.message);
    return json({ error: 'account storage unavailable' }, 502);
  }
}

/** The AniList token kept for the account, so every device logged in can save to AniList. */
export async function anilistToken(env, stores, user, now = Date.now()) {
  if (!stores?.accounts || !user.ani) return null;
  const { rec } = await record(stores.accounts, user.acct);
  return rec.aniTok ? unseal(rec.aniTok, env.SESSION_SECRET, now)?.token ?? null : null;
}
