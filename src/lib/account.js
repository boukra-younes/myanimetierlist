// Login, save and backup API calls.
import { accountFetch } from './session.js';

async function call(url, options) {
  const res = await accountFetch(url, options);
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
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
/** Takes the MyAnimeList or AniList login off the account (only the one it was not made with). */
export const unlinkLogin = (kind) =>
  call('/api/me', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ unlink: kind }) });
/** The AniList login kept with the account, for this device. */
export async function anilistToken() {
  const { status, body } = await call('/api/me?token=1').catch(() => ({}));
  return status === 200 ? body?.anilistToken ?? '' : '';
}
