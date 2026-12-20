// Logging in from the app, with the same accounts as the website.
// MyAnimeList: in the phone's browser (Google sign-in refuses app web views); the site hands back a one-time code
// through com.myanimetierlist.app://login, which is posted here with the secret behind the challenge (server/auth.js).
// AniList: its page in a web view inside the app; the token comes back in the address it sends the person to.
import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { SITE } from '../shims/browser';
import { anilistLoginUrl, setToken } from '../../../src/lib/anilistSync.js';

export const APP_LINK = 'com.myanimetierlist.app://login';
const base64url = (b64) => b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const toBase64 = (bytes) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return globalThis.btoa(s); };

/** Resolves to 'ok', 'cancel' or 'failed'. `link` adds MyAnimeList to the account already logged in. */
export async function malLogin(link = false) {
  const verifier = base64url(toBase64(Crypto.getRandomBytes(32)));
  const challenge = base64url(await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 }));
  const result = await WebBrowser.openAuthSessionAsync(`${SITE}/api/login?app=${challenge}${link ? '&link=1' : ''}`, APP_LINK);
  if (result.type !== 'success') return 'cancel';
  const code = new URL(result.url).searchParams.get('code');
  if (!code) return 'failed';
  const res = await fetch('/api/callback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, verifier }) }).catch(() => null);
  return res?.ok ? 'ok' : 'failed';
}

export { anilistLoginUrl };
/** The token AniList put in the address it sent the person to, if this is that address. */
export function anilistTokenFrom(url) {
  if (!url.startsWith(SITE) || !url.includes('#')) return null;
  const hash = new URLSearchParams(url.split('#')[1]);
  return hash.get('access_token') || null;
}
/** Logs in (or links) with an AniList token: 'ok' or a reason. */
export async function anilistLogin(token, link = false) {
  const res = await fetch('/api/callback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ anilist: token, link }) }).catch(() => null);
  if (!res?.ok) return (await res?.json().catch(() => null))?.error ?? 'AniList login failed. Please try again.';
  setToken(token);
  return 'ok';
}
