import { useEffect, useState } from 'react';
import { startAnilistLogin } from '../lib/anilistSync.js';
import { anilistLoginAvailable, startAppLogin } from '../lib/native.js';
import logoDark from '../logos/MyAnimeTierList-Midnight-Neon.svg';
import logoLight from '../logos/MyAnimeTierList-Classic-Violet.svg';

const TIERS = [['S', '#ff7f7f'], ['A', '#ffbf7f'], ['B', '#ffdf7f'], ['C', '#bfff7f'], ['D', '#7fbfff']];
const PERKS = [
  ['Your list, already there', 'Your MyAnimeList or AniList loads by itself, and the two are kept the same.'],
  ['Rank and rate', 'Drag shows into tiers and change status or score from here.'],
  ['Know what to watch next', 'Recommendations built from what you loved.'],
];

export default function Login({ auth, onGuest }) {
  const [problem, setProblem] = useState(() => {
    const params = new URLSearchParams(location.search);
    if (!['failed', 'link-failed'].includes(params.get('login'))) return '';
    history.replaceState(null, '', location.pathname);
    return params.get('why')?.slice(0, 200) || 'MyAnimeList login failed. Please try again.';
  });
  const [aniOk, setAniOk] = useState(true);
  useEffect(() => { anilistLoginAvailable().then(setAniOk); }, []);
  const blocked = () => {
    if (auth.unavailable) setProblem('Login needs the server functions, which are not deployed here');
    else if (auth.offline) setProblem('You are offline');
    else return false;
    return true;
  };
  const signIn = () => { if (!blocked() && !startAppLogin()) location.assign('/api/login'); };
  const signInAni = () => { if (!blocked()) startAnilistLogin(false); };

  return (
    <main className="login">
      <div className="login-card">
        <picture>
          <source srcSet={logoLight} media="(prefers-color-scheme: light)" />
          <img className="login-logo" src={logoDark} alt="MyAnimeTierList" />
        </picture>
        <h1>Rank every anime you’ve watched</h1>
        <div className="login-tiers" aria-hidden="true">{TIERS.map(([name, color]) => <span key={name} style={{ background: color }}>{name}</span>)}</div>
        <ul>{PERKS.map(([title, about]) => <li key={title}><strong>{title}</strong><span>{about}</span></li>)}</ul>
        {problem && <p role="alert" className="warning">{problem}</p>}
        <button className="primary login-main" onClick={signIn}>Log in with MyAnimeList</button>
        {aniOk && <button className="login-main login-ani" onClick={signInAni}>Log in with AniList</button>}
        <p className="muted">You sign in on myanimelist.net or anilist.co. This site never sees your password.</p>
        <button className="link" onClick={onGuest}>Continue without an account</button>
      </div>
    </main>
  );
}
