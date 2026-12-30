import { useEffect, useState } from 'react';
import Dialog from './Dialog.jsx';
import Icon from './Icon.jsx';
import { linkFor, mine, publish, unpublish } from '../lib/shareApi.js';

/** Publish the tier list at a link anyone can open, update it, or take it down. */
export default function ShareLink({ page = false, list, user, onSignIn, notify, onClose }) {
  const [id, setId] = useState(null); // the link, once there is one
  const [loading, setLoading] = useState(!!user);
  const [busy, setBusy] = useState(false);
  const [scores, setScores] = useState(false);
  const [showName, setShowName] = useState(false);
  const [error, setError] = useState('');
  const ranked = list.tiers.reduce((n, t) => n + t.items.length, 0);

  useEffect(() => {
    if (!user) return;
    mine().then(({ status, body }) => { if (status === 200) setId(body.shares?.[list.id] ?? null); }).finally(() => setLoading(false));
  }, [user, list.id]);

  const send = async () => {
    setBusy(true); setError('');
    const { status, body } = await publish(list, { scores, showName }).catch(() => ({ status: 0, body: null }));
    setBusy(false);
    if (status === 200) { setId(body.id); notify(id ? 'The shared list is updated' : 'Your link is ready'); } else setError(body?.error ?? 'Could not publish right now. Try again.');
  };
  const remove = async () => {
    setBusy(true);
    const { status } = await unpublish(list.id).catch(() => ({ status: 0 }));
    setBusy(false);
    if (status === 200) { setId(null); notify('The link no longer works'); } else setError('Could not remove it right now. Try again.');
  };
  const copy = () => navigator.clipboard.writeText(linkFor(id)).then(() => notify('Link copied'), () => notify('This browser would not let the site copy', true));

  const content = (
    <>
      {!user ? (
        <>
          <p>A link needs a login, so it stays yours to update or remove.</p>
          <div className="row end">{!page && <button onClick={onClose}>Close</button>}<button className="primary" onClick={() => { if (!page) onClose(); onSignIn(); }}>Log in</button></div>
        </>
      ) : loading ? <p className="muted" role="status">Checking…</p> : (
        <>
          <p>Anyone with the link can see <strong>{list.title}</strong>: your tiers, and the titles and covers in them ({ranked} ranked). They do not need an account, and can re-rank it for themselves.</p>
          <label><input type="checkbox" checked={scores} onChange={(e) => setScores(e.target.checked)} /> Show my scores</label>
          <label><input type="checkbox" checked={showName} onChange={(e) => setShowName(e.target.checked)} /> Show my name ({user.name})</label>
          <p className="muted">It is a snapshot. Press Update after you change your list. Shows not placed in a tier are not shared.</p>
          {id && (
            <div className="row my-2.5 [&_input]:flex-[1_1_220px] [&_input]:min-w-0">
              <input readOnly value={linkFor(id)} aria-label="Your link" onFocus={(e) => e.target.select()} />
              <button onClick={copy}><Icon name="copy" /> Copy</button>
              <a className="button" href={linkFor(id)} target="_blank" rel="noreferrer"><Icon name="external" /> Open</a>
            </div>
          )}
          {error && <p className="text-danger text-[.85rem]" role="alert">{error}</p>}
          <div className="row end">
            {id && <button className="danger" disabled={busy} onClick={remove}>Stop sharing</button>}
            <button className="primary" disabled={busy || !ranked} onClick={send}><Icon name="link" /> {busy ? 'Working…' : id ? 'Update link' : 'Create link'}</button>
          </div>
          {!ranked && <p className="muted">Rank some shows first.</p>}
        </>
      )}
    </>
  );
  return page ? content : <Dialog title="Share a link" onClose={onClose}>{content}</Dialog>;
}
