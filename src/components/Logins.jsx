import { useEffect, useState } from 'react';
import * as api from '../lib/account.js';
import { forget } from '../lib/session.js';
import { startAnilistLogin } from '../lib/anilistSync.js';
import { anilistLoginAvailable, startAppLogin } from '../lib/native.js';
import { Confirm } from './Dialog.jsx';

const SITES = [['mal', 'MyAnimeList'], ['ani', 'AniList']];

/** Starts linking MyAnimeList ('mal') or AniList ('ani') to the account logged in. */
export function linkSite(kind) {
  if (kind === 'ani') return startAnilistLogin(true);
  if (!startAppLogin(true)) location.assign('/api/login?link=1');
}

/** False in phone apps too old for AniList's login. */
export function useAniLogin() {
  const [ok, setOk] = useState(true);
  useEffect(() => { anilistLoginAvailable().then(setOk); }, []);
  return ok;
}

/** The logins of the account: link the other site, or take off the one it was not made with. */
export default function Logins({ user, notify }) {
  const aniOk = useAniLogin();
  const [unlinking, setUnlinking] = useState(null);
  if (!user) return null;
  const link = linkSite;
  const unlink = async (kind) => {
    const res = await api.unlinkLogin(kind).catch(() => null);
    if (res?.status === 200) { forget(); location.reload(); }
    else notify(res?.body?.error ?? 'Could not unlink. Try again.', true);
  };
  return (
    <div className="grid gap-2 mt-2.5">
      {SITES.map(([kind, label]) => {
        const who = user[kind];
        return (
          <div className="row login-row justify-between flex-wrap gap-2 py-2 px-2.5 border border-line rounded-[10px] [&>span:first-child]:min-w-0 [&>span:first-child]:[overflow-wrap:anywhere]" key={kind}>
            <span><strong>{label}</strong> <span className="muted">{who ? `· ${who.name}` : '· not linked'}</span></span>
            {who && user.main === kind && <span className="muted">Main login</span>}
            {who && user.main !== kind && <button onClick={() => setUnlinking(kind)}>Unlink</button>}
            {!who && (kind !== 'ani' || aniOk) && <button className="primary" onClick={() => link(kind)}>Link {label}</button>}
            {!who && kind === 'ani' && !aniOk && <span className="muted">Update the app to link AniList</span>}
          </div>
        );
      })}
      <p className="muted">
        {user.mal && user.ani
          ? 'Your MyAnimeList and AniList lists are kept the same: a change on either site, or here, reaches the other. Either login opens this account.'
          : 'Link the other site to log in with either one and keep both lists the same.'}
      </p>
      {unlinking && (
        <Confirm title={`Unlink ${unlinking === 'mal' ? 'MyAnimeList' : 'AniList'}?`} action="Unlink" onClose={() => setUnlinking(null)} onConfirm={() => unlink(unlinking)}
          message="The two lists stop being kept the same, and that login no longer opens this account. Nothing is deleted on either site." />
      )}
    </div>
  );
}
