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

/** Returns the saved tier list, or null when nothing is saved yet. */
export async function loadSaved() {
  const r = await fetch("/api/tierlist", opts);
  if (r.status === 404) return null;
  if (r.status === 401) throw Object.assign(new Error("logged out"), { loggedOut: true });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

export async function saveRemote(state) {
  const r = await fetch("/api/tierlist", {
    ...opts,
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(state),
  });
  if (r.status === 401) throw Object.assign(new Error("logged out"), { loggedOut: true });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
}

export const login = () => { window.location.href = "/api/login"; };
export const logout = () => { window.location.href = "/api/logout"; };
