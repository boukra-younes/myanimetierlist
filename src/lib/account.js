// Talking to the site's login and save functions.

const opts = { credentials: "same-origin" };
const isJson = (r) => (r.headers.get("content-type") || "").includes("json");

/** Returns { available: false } when the login function isn't deployed, else { available: true, me } */
export async function getMe() {
  try {
    const r = await fetch("/api/me", opts);
    if (!isJson(r)) return { available: false };
    return { available: true, me: r.ok ? await r.json() : null };
  } catch {
    return { available: false };
  }
}

const loggedOut = () => Object.assign(new Error("logged out"), { loggedOut: true });

/** Returns { rev, workspace } for the saved tier lists, or null when nothing is saved yet. */
export async function loadSaved() {
  const r = await fetch("/api/tierlist", opts);
  if (r.status === 404) return null;
  if (r.status === 401) throw loggedOut();
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

/**
 * Saves the whole workspace. `baseRev` is the revision this copy was based on; if the account has moved on
 * (another device saved) the server answers 409 and we throw { conflict: true, rev, workspace } so the caller can merge.
 */
export async function saveRemote(workspace, baseRev) {
  const r = await fetch("/api/tierlist", {
    ...opts,
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ baseRev, workspace }),
  });
  if (r.status === 401) throw loggedOut();
  if (r.status === 409) {
    const j = await r.json().catch(() => ({}));
    throw Object.assign(new Error(j.error || "conflict"), { conflict: !!j.workspace, rev: j.rev, workspace: j.workspace });
  }
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new Error(j.error || `HTTP ${r.status}`);
  }
  return r.json(); // { ok, rev }
}

/** Automatic account snapshots, newest first: [{ id, at, lists, items }] */
export async function listBackups() {
  const r = await fetch("/api/tierlist/backups", opts);
  if (r.status === 401) throw loggedOut();
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()).backups;
}

export async function loadBackup(id) {
  const r = await fetch(`/api/tierlist/backups?id=${encodeURIComponent(id)}`, opts);
  if (r.status === 401) throw loggedOut();
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()).workspace;
}

export const login = () => { window.location.href = "/api/login"; };
export const logout = () => { window.location.href = "/api/logout"; };

export async function getShares() {
  const r = await fetch("/api/share", opts);
  if (r.status === 401) throw loggedOut();
  if (!r.ok || !isJson(r)) throw new Error(`HTTP ${r.status}`);
  return (await r.json()).shares;
}

export async function saveShare(body) {
  const r = await fetch("/api/share", { ...opts, method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = isJson(r) ? await r.json().catch(() => ({})) : {};
  if (!r.ok || !j.share) throw new Error(j.error || `HTTP ${r.status}`);
  return j.share;
}

const MAL_STATUS = { Watching: "watching", Completed: "completed", "On-Hold": "on_hold", Dropped: "dropped", "Plan to Watch": "plan_to_watch" };
export const LIST_STATUSES = Object.keys(MAL_STATUS);

/** Changes one show on the logged-in person's real MyAnimeList list. Throws with a readable message. */
export async function updateMal(id, { status, score }) {
  const body = { id };
  if (status !== undefined) body.status = MAL_STATUS[status];
  if (score !== undefined) body.score = score;
  const r = await fetch("/api/mallist", { ...opts, method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `HTTP ${r.status}`);
}
