import { useEffect, useMemo, useState } from 'react';
import { Cover } from './AnimeCard.jsx';
import Icon from './Icon.jsx';
import ShareImage from './ShareImage.jsx';
import { fetchShared } from '../lib/shareApi.js';
import { useAiringOf } from '../lib/ongoing.js';

const when = (t) => new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });

/** A tier list someone published: read-only for everyone, and a copy that anyone can re-rank (and save as a picture). */
export default function SharedList({ id }) {
  const [state, setState] = useState({ status: 'loading' });
  const [remix, setRemix] = useState(null); // { id: tier index, or -1 for not placed yet }
  const [picked, setPicked] = useState(null);
  const [picture, setPicture] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    fetchShared(id).then(
      ({ status, body }) => setState(status === 200 ? { status: 'ready', snap: body } : { status: status === 404 ? 'gone' : 'error' }),
      () => setState({ status: 'error' }),
    );
  }, [id]);

  const snap = state.snap;
  const theirs = useMemo(() => Object.fromEntries((snap?.tiers ?? []).flatMap((t, i) => t.items.map((s) => [s.id, i]))), [snap]);
  const shows = useMemo(() => Object.fromEntries((snap?.tiers ?? []).flatMap((t) => t.items.map((s) => [s.id, s]))), [snap]);
  useAiringOf(useMemo(() => Object.keys(shows), [shows]));
  const placement = remix ?? theirs;
  const tiers = (snap?.tiers ?? []).map((t, i) => ({ ...t, show: Object.keys(placement).filter((sid) => placement[sid] === i).map((sid) => shows[sid]) }));
  // Their order inside a tier is kept for the ones that stay.
  const order = (a, b) => (theirs[a.id] === theirs[b.id] ? snap.tiers[theirs[a.id]].items.findIndex((x) => x.id === a.id) - snap.tiers[theirs[a.id]].items.findIndex((x) => x.id === b.id) : 0);
  const unplaced = Object.keys(placement).filter((sid) => placement[sid] === -1).map((sid) => shows[sid]);
  const place = (to) => { setRemix({ ...placement, [picked]: to }); setPicked(null); };

  if (state.status === 'loading') return <p className="loading" role="status">Loading…</p>;
  if (state.status !== 'ready') {
    return (
      <main className="max-w-[1100px] mx-auto pt-6 px-4 pb-12">
        <h1>{state.status === 'gone' ? 'This list is not shared any more' : 'Could not load this list'}</h1>
        <p className="muted">{state.status === 'gone' ? 'The link may be wrong, or its owner stopped sharing it.' : 'Check your connection and try again.'}</p>
        <a className="button primary" href="/">Make your own tier list</a>
      </main>
    );
  }

  const remixList = remix && {
    id: 'remix', title: `${snap.title} (my remix)`,
    tiers: tiers.map((t, i) => ({ id: `t${i}`, name: t.name, color: t.color, items: t.show.map((s) => s.id) })),
    items: Object.fromEntries(Object.values(shows).map((s) => [s.id, { id: s.id, title: s.title, img: s.img, score: 0 }])),
  };
  const cover = (s, mine) => (
    <li key={s.id} className="relative grid w-[84px] max-[520px]:w-[68px] m-0 [&>a]:block [&>a]:w-full [&>a]:aspect-[2/3] [&>a]:rounded-lg [&>a]:overflow-hidden [&_:is(img,.nocover)]:grid [&_:is(img,.nocover)]:place-items-center [&_:is(img,.nocover)]:size-full [&_:is(img,.nocover)]:object-cover [&_:is(img,.nocover)]:[background:var(--raised)] [&_:is(img,.nocover)]:text-[.68rem] [&_:is(img,.nocover)]:text-center [&_:is(img,.nocover)]:p-[3px]">
      {mine
        ? <button className="block w-full aspect-[2/3] rounded-lg overflow-hidden p-0 min-h-0 min-w-0 border-2 border-transparent bg-transparent aria-pressed:border-accent aria-pressed:shadow-[0_0_0_3px_var(--accent)]" aria-pressed={picked === s.id} onClick={() => setPicked(picked === s.id ? null : s.id)} aria-label={`${s.title}${picked === s.id ? ', picked' : ''}`}><Cover item={s} /></button>
        : <a href={`https://myanimelist.net/anime/${s.id}`} target="_blank" rel="noreferrer" aria-label={`${s.title} on MyAnimeList`}><Cover item={s} /></a>}
      <span className="mt-[3px] text-[.7rem] leading-[1.2] overflow-hidden [display:-webkit-box] [-webkit-line-clamp:2] [-webkit-box-orient:vertical]">{s.title}</span>
      {s.score && !remix && <span className="absolute top-1 right-1 inline-flex gap-0.5 items-center py-px px-1.5 rounded-full bg-[#000b] text-white text-[.72rem] font-bold"><Icon name="star" /> {s.score}</span>}
    </li>
  );

  return (
    <main className="max-w-[1100px] mx-auto pt-6 px-4 pb-12">
      <header className="[&_h1]:mt-1 [&_h1]:mx-0 [&_h1]:mb-3">
        <p className="muted">Shared tier list{snap.by ? ` by ${snap.by}` : ''} · {when(snap.at)}</p>
        <h1>{remix ? `${snap.title} (my remix)` : snap.title}</h1>
        <div className="row">
          {!remix
            ? <button className="primary" onClick={() => setRemix({ ...theirs })}><Icon name="sort" /> Remix it</button>
            : (
              <>
                <button onClick={() => { setRemix(Object.fromEntries(Object.keys(theirs).map((k) => [k, -1]))); setPicked(null); }}>Start empty</button>
                <button onClick={() => { setRemix(null); setPicked(null); }}>Back to theirs</button>
                <button className="primary" onClick={() => setPicture(true)}><Icon name="image" /> Save my remix as image</button>
              </>
            )}
          <a className="button" href="/">Make your own</a>
        </div>
        {remix && <p className="muted">Tap a show, then tap the tier to put it in. Nothing is saved: it is your own copy.</p>}
        {note && <p role="status" className="muted">{note}</p>}
      </header>

      {remix && picked && (
        <div className="sticky top-2 z-5 flex flex-wrap items-center gap-1.5 my-3 p-2.5 border border-line rounded-card bg-surface shadow-card" role="group" aria-label={`Place ${shows[picked].title}`}>
          <strong>Place &ldquo;{shows[picked].title}&rdquo; in</strong>
          {tiers.map((t, i) => <button key={i} className="border-(--tier)" style={{ '--tier': t.color }} onClick={() => place(i)}>{t.name}</button>)}
          <button onClick={() => place(-1)}>Not placed</button>
          <button onClick={() => setPicked(null)}>Cancel</button>
        </div>
      )}

      <div className="grid gap-2.5 my-4">
        {tiers.map((t, i) => (
          <section key={i} className="grid grid-cols-[76px_minmax(0,1fr)] items-stretch border border-line rounded-card bg-glass overflow-hidden [&_h2]:grid [&_h2]:place-items-center [&_h2]:m-0 [&_h2]:p-2 [&_h2]:text-[1.4rem] [&_h2]:text-[#14141a] [&_h2]:break-words [&_h2]:text-center max-[520px]:grid-cols-[52px_minmax(0,1fr)] max-[520px]:[&_h2]:text-[1.1rem] max-[520px]:[&_h2]:p-1" aria-label={`Tier ${t.name}`}>
            <h2 style={{ background: t.color, ...(t.name.length > 6 && { fontSize: '.85rem' }) }}>{t.name}</h2>
            <ul className="flex flex-wrap gap-2 m-0 p-2.5 list-none min-h-[60px]">{[...t.show].sort(order).map((s) => cover(s, !!remix))}</ul>
            {!t.show.length && <p className="muted self-center my-0 mx-2.5">{remix ? 'Empty' : ''}</p>}
          </section>
        ))}
      </div>
      {remix && (
        <section className="grid grid-cols-[76px_minmax(0,1fr)] items-stretch border border-line rounded-card bg-glass overflow-hidden [&_h2]:grid [&_h2]:place-items-center [&_h2]:m-0 [&_h2]:p-2 [&_h2]:text-[1.4rem] [&_h2]:text-[#14141a] [&_h2]:break-words [&_h2]:text-center max-[520px]:grid-cols-[52px_minmax(0,1fr)] max-[520px]:[&_h2]:text-[1.1rem] max-[520px]:[&_h2]:p-1" aria-label="Not placed yet">
          <h2 className="bg-raised text-fg! text-[.9rem]!">Not placed yet</h2>
          <ul className="flex flex-wrap gap-2 m-0 p-2.5 list-none min-h-[60px]">{unplaced.map((s) => cover(s, true))}</ul>
          {!unplaced.length && <p className="muted self-center my-0 mx-2.5">Everything is in a tier.</p>}
        </section>
      )}
      <p className="muted mt-6 text-center">Made with <a href="/">MyAnimeTierList</a>. Covers and titles come from MyAnimeList.</p>
      {picture && remixList && <ShareImage list={remixList} notify={(m) => setNote(m)} onClose={() => setPicture(false)} />}
    </main>
  );
}
