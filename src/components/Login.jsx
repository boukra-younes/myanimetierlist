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
    history.replaceState(history.state, '', location.pathname);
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
    <main className="min-h-screen min-h-dvh grid place-items-center p-5 bg-[radial-gradient(900px_500px_at_50%_-10%,color-mix(in_srgb,var(--accent)_30%,transparent),transparent_70%)]">
      <div className="w-[min(100%,460px)] flex flex-col items-center gap-3.5 text-center py-[34px] px-7 bg-surface border border-line rounded-[28px] shadow-card [&_h1]:m-0 [&_h1]:text-[clamp(1.4rem,5vw,1.9rem)] [&_p]:m-0 [&_p]:text-[.85rem] [&_ul]:list-none [&_ul]:m-0 [&_ul]:p-0 [&_ul]:text-left [&_ul]:grid [&_ul]:gap-2.5 [&_li]:grid [&_li]:m-0 [&_li_span]:text-muted [&_li_span]:text-[.88rem]">
        <picture>
          <source srcSet={logoLight} media="(prefers-color-scheme: light)" />
          <img className="w-[min(260px,80%)] h-auto block mx-auto" src={logoDark} alt="MyAnimeTierList" />
        </picture>
        <h1>Rank every anime you’ve watched</h1>
        <div className="flex gap-1.5 [&_span]:size-10 [&_span]:grid [&_span]:place-items-center [&_span]:rounded-xl [&_span]:font-extrabold [&_span]:text-[#17171a]" aria-hidden="true">{TIERS.map(([name, color]) => <span key={name} style={{ background: color }}>{name}</span>)}</div>
        <ul>{PERKS.map(([title, about]) => <li key={title}><strong>{title}</strong><span>{about}</span></li>)}</ul>
        {problem && <p role="alert" className="warning">{problem}</p>}
        <button className="primary w-full p-3 text-[1rem] font-bold" onClick={signIn}>Log in with MyAnimeList</button>
        {aniOk && <button className="w-full p-3 text-[1rem] font-bold mt-2 bg-[#02a9ff] hover:bg-[#0295e0] text-white border-transparent" onClick={signInAni}>Log in with AniList</button>}
        <p className="muted">You sign in on myanimelist.net or anilist.co. This site never sees your password.</p>
        <button className="link" onClick={onGuest}>Continue without an account</button>
      </div>
    </main>
  );
}
