import { useEffect, useState } from 'react';
import { CARD, LABEL, SECTION } from '../lib/ui.js';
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

const PERSON = 'flex items-center gap-2 min-w-0 [&_span]:grid [&_span]:min-w-0 [&_:is(strong,small)]:truncate [&_strong]:text-[.85rem] [&_small]:text-[.75rem]';
const Face = ({ src }) => (src ? <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="face block" aria-hidden="true" />);

/** The main characters and who voices them, as on AniList. */
export function Cast({ credits }) {
  if (!credits?.characters?.length) return null;
  return (
    <section className={SECTION} aria-label="Characters">
      <h3 className={LABEL}>Characters</h3>
      <ul className="plain grid gap-2 grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] [&>li]:flex [&>li]:justify-between [&>li]:gap-2 [&>li]:p-1.5 [&>li]:rounded-[10px] [&>li]:bg-raised [&>li]:min-w-0 [&_:is(img,.face)]:flex-none [&_:is(img,.face)]:w-[42px] [&_:is(img,.face)]:h-14 [&_:is(img,.face)]:rounded-md [&_:is(img,.face)]:object-cover [&_:is(img,.face)]:bg-line">
        {credits.characters.map((c) => (
          <li key={c.id}>
            <div className={PERSON}><Face src={c.img} /><span><strong>{c.name}</strong><small className="muted">{c.main ? 'Main' : 'Supporting'}</small></span></div>
            {c.voice && <div className={`${PERSON} text-right`}><span><strong>{c.voice.name}</strong><small className="muted">Japanese</small></span><Face src={c.voice.img} /></div>}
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
    <section className={CARD} aria-label="Staff">
      <h3 className={LABEL}>Staff</h3>
      <ul className="plain grid gap-2 [&_:is(img,.face)]:flex-none [&_:is(img,.face)]:size-9 [&_:is(img,.face)]:rounded-full [&_:is(img,.face)]:object-cover [&_:is(img,.face)]:bg-line">
        {credits.staff.map((s) => (
          <li key={s.id} className={PERSON}><Face src={s.img} /><span><strong>{s.name}</strong><small className="muted">{s.roles.join(', ')}</small></span></li>
        ))}
      </ul>
    </section>
  );
}
