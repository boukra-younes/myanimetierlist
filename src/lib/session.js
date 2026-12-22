// Who is logged in. The account seen last time is remembered in this browser, so its own list can be shown at once,
// before the server has answered. Until the server confirms that it is still the same login, every request made for
// the account waits here: one account's list can never be loaded or saved into another's.
const KEY = 'atl:me';
let expected = null; // id of the remembered account, until the server confirms it
let asking = null;
let tell = () => {};

async function ask() {
  try {
    const res = await fetch('/api/me');
    const body = await res.json().catch(() => null);
    // A server from before AniList logins names only the MyAnimeList account.
    if (res.status === 200 && body?.id) return { user: 'mal' in body ? body : { ...body, mal: { id: body.id, name: body.name }, ani: null, main: 'mal' } };
    if (res.status === 401 && body) return { user: null };
    return { unavailable: true };
  } catch { return { offline: true }; }
}

function remember(user) {
  try { if (user) localStorage.setItem(KEY, JSON.stringify(user)); else localStorage.removeItem(KEY); } catch { /* storage blocked: the server is asked first, as always */ }
}

export function forget() { remember(null); expected = null; }

function remembered() {
  try {
    const user = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return user?.id != null && typeof user.name === 'string' ? user : null;
  } catch { return null; }
}

/** One question to the server at a time. Offline, the next request asks again. */
function confirm() {
  asking ??= ask().then((auth) => {
    asking = null;
    if (!('user' in auth)) {
      if (expected === null) tell(auth); // nothing to show meanwhile
      return { same: false };
    }
    const same = expected === null || auth.user?.id === expected;
    expected = null;
    remember(auth.user);
    tell(auth);
    return { same };
  });
  return asking;
}

/**
 * Starts the session. Returns the remembered account to show now, or null when there is none; `onAuth` gets the
 * server's answer: {user} | {user: null}, and without a remembered account also {unavailable: true} | {offline: true}.
 */
export function startSession(onAuth) {
  const user = remembered();
  expected = user ? user.id : null;
  tell = onAuth;
  confirm();
  return user;
}

/** fetch() for everything that belongs to the account. Fails like a lost connection while the login is not confirmed. */
export async function accountFetch(url, options) {
  if (expected !== null) {
    const { same } = await confirm();
    if (!same) throw new TypeError('The login could not be confirmed');
  }
  return fetch(url, options);
}
