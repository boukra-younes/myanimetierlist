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
      <main className="shared">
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
    <li key={s.id} className="sh-card">
      {mine
        ? <button className="sh-pick" aria-pressed={picked === s.id} onClick={() => setPicked(picked === s.id ? null : s.id)} aria-label={`${s.title}${picked === s.id ? ', picked' : ''}`}><Cover item={s} /></button>
        : <a href={`https://myanimelist.net/anime/${s.id}`} target="_blank" rel="noreferrer" aria-label={`${s.title} on MyAnimeList`}><Cover item={s} /></a>}
      <span className="sh-name">{s.title}</span>
      {s.score && !remix && <span className="sh-score"><Icon name="star" /> {s.score}</span>}
    </li>
  );

  return (
    <main className="shared">
      <header className="sh-head">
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
        <div className="sh-bar" role="group" aria-label={`Place ${shows[picked].title}`}>
          <strong>Place &ldquo;{shows[picked].title}&rdquo; in</strong>
          {tiers.map((t, i) => <button key={i} className="sh-tier-btn" style={{ '--tier': t.color }} onClick={() => place(i)}>{t.name}</button>)}
          <button onClick={() => place(-1)}>Not placed</button>
          <button onClick={() => setPicked(null)}>Cancel</button>
        </div>
      )}

      <div className="sh-tiers">
        {tiers.map((t, i) => (
          <section key={i} className="sh-tier" aria-label={`Tier ${t.name}`}>
            <h2 style={{ background: t.color, ...(t.name.length > 6 && { fontSize: '.85rem' }) }}>{t.name}</h2>
            <ul className="sh-row">{[...t.show].sort(order).map((s) => cover(s, !!remix))}</ul>
            {!t.show.length && <p className="muted sh-empty">{remix ? 'Empty' : ''}</p>}
          </section>
        ))}
      </div>
      {remix && (
        <section className="sh-tier" aria-label="Not placed yet">
          <h2 className="sh-un">Not placed yet</h2>
          <ul className="sh-row">{unplaced.map((s) => cover(s, true))}</ul>
          {!unplaced.length && <p className="muted sh-empty">Everything is in a tier.</p>}
        </section>
      )}
      <p className="muted sh-foot">Made with <a href="/">MyAnimeTierList</a>. Covers and titles come from MyAnimeList.</p>
      {picture && remixList && <ShareImage list={remixList} notify={(m) => setNote(m)} onClose={() => setPicture(false)} />}
    </main>
  );
}
