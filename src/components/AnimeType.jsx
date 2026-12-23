import { useState } from 'react';
import { THEMES, makeTypeImage } from '../lib/tierImage.js';
import { pref } from '../lib/storage.js';
import { Cover } from './AnimeCard.jsx';
import { Web } from './charts.jsx';
import Icon from './Icon.jsx';

/** "Your anime type": the name, why, the six habits as a web, the shows that say it best, and a picture to share. */
export default function AnimeType({ type, name, favourites, notify, onDetails }) {
  const [busy, setBusy] = useState('');
  if (type.need) {
    return (
      <div className="panel grid gap-1.5">
        <strong className="font-display text-[1.2rem]">Not enough to go on yet</strong>
        <p className="muted m-0">{type.need} more watched {type.need === 1 ? 'show' : 'shows'} with known genres and your type appears here.</p>
        <progress className="w-full max-w-[320px] h-2" value={10 - type.need} max="10" aria-label="Shows needed for your anime type" />
      </div>
    );
  }
  const traits = type.traits.filter((t) => t.value !== null);
  const save = () => {
    setBusy('Drawing…');
    makeTypeImage({ type, name, favourites }, THEMES[pref.get('image-theme')] ? pref.get('image-theme') : 'midnight', (done, total) => setBusy(`Loading cover ${done} of ${total}…`))
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        Object.assign(document.createElement('a'), { href: url, download: 'my-anime-type.png' }).click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        notify('Your anime type is saved as a picture.');
      }, (e) => notify(e.message, true))
      .finally(() => setBusy(''));
  };
  return (
    <div className="panel anime-type grid grid-cols-[minmax(0,1fr)_minmax(0,340px)] max-tab:grid-cols-1 gap-x-8 gap-y-3 items-center p-6 max-tab:p-4 bg-[linear-gradient(135deg,color-mix(in_srgb,var(--accent)_20%,var(--surface)),var(--surface)_65%)]">
      <div className="grid gap-3 min-w-0">
        <strong className="font-display font-extrabold text-[clamp(1.7rem,5vw,2.7rem)] leading-[1.05] tracking-[-.02em] text-balance">{type.name}</strong>
        <p className="m-0 max-w-[52ch]">{type.about}{type.second && <span className="muted"> With a bit of the {type.second} in you.</span>}</p>
        <ul className="list-none m-0 p-0 grid gap-1.5 text-[.9rem] [&_li]:m-0 [&_li]:flex [&_li]:gap-2 [&_li]:items-baseline [&_svg]:text-accent" aria-label="Why">
          {type.facts.map((f) => <li key={f}><Icon name="check" /> <span>{f}</span></li>)}
        </ul>
        {type.shows.length > 0 && (
          <div>
            <h3 className="mt-1!">The shows that say it best</h3>
            <ul className="list-none m-0 p-0 grid grid-cols-5 gap-2 max-w-[400px] [&_li]:m-0">
              {type.shows.map((s) => (
                <li key={s.id}><button className="block w-full aspect-[225/320] p-0 border-0 rounded-lg overflow-hidden [&_:is(img,.nocover)]:size-full [&_img]:object-cover [&_.nocover]:text-[.6rem]" onClick={() => onDetails(s.id)} aria-label={`Details of ${s.title}`} title={s.title}><Cover item={s} badge={false} /></button></li>
              ))}
            </ul>
          </div>
        )}
        <button className="primary justify-self-start inline-flex items-center gap-1.5" onClick={save} disabled={!!busy}><Icon name="image" /> {busy || 'Save as picture'}</button>
      </div>
      {traits.length > 2 && (
        <div className="min-w-0">
          <Web label="Your habits" rows={traits} />
          <details className="[&_summary]:cursor-pointer text-[.85rem] text-center">
            <summary className="muted">What the web shows</summary>
            <ul className="list-none mt-2 mb-0 p-0 grid gap-1 text-left [&_li]:m-0">
              {traits.map((t) => <li key={t.key}><strong>{t.label}</strong> <span className="muted">{t.detail}</span></li>)}
            </ul>
          </details>
        </div>
      )}
    </div>
  );
}
