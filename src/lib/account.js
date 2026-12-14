// Login, save and backup API calls.
async function call(url, options) {
  const res = await fetch(url, options);
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

/** {user} | {user: null} | {unavailable: true} */
export async function whoAmI() {
  try {
    const { status, body } = await call('/api/me');
    if (status === 200 && body?.id) return { user: body };
    if (status === 401 && body) return { user: null };
    return { unavailable: true };
  } catch { return { offline: true }; }
}
export const logout = () => call('/api/logout', { method: 'POST' });
export const loadRemote = () => call('/api/tierlist');
export async function saveRemote(baseRev, workspace) {
  let body = JSON.stringify({ baseRev, workspace });
  let type = 'application/json';
  if (typeof CompressionStream === 'function') {
    body = await new Response(new Blob([body]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
    type = 'application/gzip';
  }
  return call('/api/tierlist', { method: 'PUT', headers: { 'content-type': type }, body });
}
export const listBackups = () => call('/api/tierlist/backups');
export const getBackup = (id) => call(`/api/tierlist/backups?id=${encodeURIComponent(id)}`);
export const backupNow = () => call('/api/tierlist/backups', { method: 'POST' });
export const writeMal = (change) =>
  call('/api/mallist', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(change) });
