import { useEffect, useState } from 'react';
import { loadCredits } from '../lib/credits.js';

/** A show's credits from AniList (shared with Statistics), or null while they load or when AniList does not answer. */
export function useShowCredits(id) {
  const [credits, setCredits] = useState(null);
  useEffect(() => {
    let live = true;
    setCredits(null);
    loadCredits([String(id)]).then(({ credits: all }) => live && setCredits(all.get(String(id)) ?? null), () => {});
    return () => { live = false; };
  }, [id]);
  return credits;
}

const Face = ({ src }) => (src ? <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="d-face-none" aria-hidden="true" />);

/** The main characters and who voices them, as on AniList. */
export function Cast({ credits }) {
  if (!credits?.characters?.length) return null;
  return (
    <section className="d-section" aria-label="Characters">
      <h3 className="d-label">Characters</h3>
      <ul className="plain d-cast">
        {credits.characters.map((c) => (
          <li key={c.id}>
            <div className="d-person"><Face src={c.img} /><span><strong>{c.name}</strong><small className="muted">{c.main ? 'Main' : 'Supporting'}</small></span></div>
            {c.voice && <div className="d-person end"><span><strong>{c.voice.name}</strong><small className="muted">Japanese</small></span><Face src={c.voice.img} /></div>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The main staff. */
export function Staff({ credits }) {
  if (!credits?.staff?.length) return null;
  return (
    <section className="d-card" aria-label="Staff">
      <h3 className="d-label">Staff</h3>
      <ul className="plain d-staff">
        {credits.staff.map((s) => (
          <li key={s.id} className="d-person"><Face src={s.img} /><span><strong>{s.name}</strong><small className="muted">{s.roles.join(', ')}</small></span></li>
        ))}
      </ul>
    </section>
  );
}
