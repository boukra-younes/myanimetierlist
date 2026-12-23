import { useEffect, useState } from 'react';
import { getPosters } from '../lib/anilist.js';
import { MAX_WIDTH, MIN_WIDTH, WIDTHS, biggest, fileName, loadPoster, posterFile, posters, saveFile, widthOf } from '../lib/poster.js';
import Dialog from './Dialog.jsx';
import Icon from './Icon.jsx';

const FORMATS = [['image/jpeg', 'JPG'], ['image/png', 'PNG']];

/** Save a show's poster: which one, how wide, and as what kind of file. */
export default function Poster({ id, title, covers, onClose }) {
  const [more, setMore] = useState([]);
  const [url, setUrl] = useState(() => posters(covers)[0]);
  const [picture, setPicture] = useState(null);
  const [error, setError] = useState('');
  const [size, setSize] = useState('original');
  const [custom, setCustom] = useState('1200');
  const [type, setType] = useState('image/jpeg');
  const [note, setNote] = useState('');

  useEffect(() => {
    let live = true;
    getPosters(id).then((found) => { if (live) { setMore(found); setUrl((u) => u ?? posters(found)[0]); } }, () => {});
    return () => { live = false; };
  }, [id]);
  const given = [...covers, ...more];
  const all = posters(given);

  useEffect(() => {
    if (!url) return undefined;
    let live = true;
    setPicture(null); setError(''); setNote('');
    loadPoster(url, given.find((u) => u && biggest(u) === url)).then((p) => live && setPicture(p), (e) => live && setError(e.message));
    return () => { live = false; };
  }, [url]); // eslint-disable-line react-hooks/exhaustive-deps

  const width = size === 'custom' ? widthOf(custom) : size === 'original' ? picture?.width : Number(size);
  const tall = (w) => Math.round(w * picture.height / picture.width);
  const save = async () => {
    try {
      const blob = await posterFile(picture, width, type);
      saveFile(blob, fileName(title, width, blob.type));
      setNote(`Saved, ${width} × ${tall(width)} pixels.`);
    } catch (e) { setNote(e.message); }
  };
  const choice = (value, name, w) => (
    <label key={value} className="flex! items-center gap-2.5 m-0! px-3 py-2 rounded-xl border border-line cursor-pointer has-checked:border-accent has-checked:bg-raised [&_input]:size-[18px]! [&_input]:min-w-0! [&_input]:shrink-0 [&_input]:min-h-0! [&_input]:p-0! [&_input]:m-0!">
      <input type="radio" name="poster-size" checked={size === value} onChange={() => setSize(value)} />
      <span className="flex-1 flex flex-wrap items-baseline justify-between gap-x-2.5">
        <span className="font-semibold">{name}</span>
        <span className="muted text-[.85rem] tabular-nums whitespace-nowrap">{picture && w ? `${w} × ${tall(w)}` : ''}</span>
      </span>
    </label>
  );

  return (
    <Dialog title="Save poster" className="w-[min(640px,calc(100vw-24px))] max-tab:w-full" onClose={onClose}>
      <div className="grid grid-cols-[200px_minmax(0,1fr)] max-tab:grid-cols-[104px_minmax(0,1fr)] max-[350px]:grid-cols-[72px_minmax(0,1fr)] gap-5 max-tab:gap-3 items-start">
        <div className={`aspect-[225/320] rounded-xl overflow-hidden bg-raised ${picture || error || !url ? '' : 'animate-pulse'}`}>
          {picture && <img className="size-full object-contain" src={picture.src} alt={`Poster of ${title}`} />}
        </div>
        <fieldset className="grid gap-2 border-0 p-0 m-0 min-w-0">
          <legend className="font-semibold mb-2 p-0">Size in pixels</legend>
          {choice('original', 'Original', picture?.width)}
          {WIDTHS.map(([name, w]) => choice(String(w), name, w))}
          {choice('custom', 'Your own', size === 'custom' ? width : null)}
          {size === 'custom' && (
            <label className="flex! items-center gap-2 m-0!">Width
              <input className="w-[110px]!" type="number" inputMode="numeric" min={MIN_WIDTH} max={MAX_WIDTH} value={custom} onChange={(e) => setCustom(e.target.value)} />
            </label>
          )}
        </fieldset>
      </div>
      {all.length > 1 && (
        <div role="group" aria-label="Choose a poster" className="flex gap-2 overflow-x-auto mt-4 pb-1.5 px-0.5 pt-0.5">
          {all.map((u, i) => (
            <button key={u} className={`shrink-0 w-14 aspect-[225/320] p-0 rounded-lg overflow-hidden ${u === url ? 'outline-2 outline-offset-1 outline-brand' : ''}`} aria-pressed={u === url} aria-label={`Poster ${i + 1}`} onClick={() => setUrl(u)}>
              <img className="size-full object-cover" src={given.find((g) => g && biggest(g) === u)} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
      <p className="muted mt-3 mb-0 min-h-[1.5em]" role="status">
        {error || note || (!url ? 'No poster is known for this show.' : !picture ? 'Loading the poster…' : !width ? `Type a width from ${MIN_WIDTH} to ${MAX_WIDTH}.` : width > picture.width ? `Larger than the original (${picture.width} pixels wide), so it will look a little softer.` : '')}
      </p>
      <div className="row end mt-2 max-tab:[&>button]:flex-1">
        <label className="flex! items-center gap-2 mr-auto! max-tab:basis-full whitespace-nowrap">Save as
          <select className="w-auto! max-tab:flex-1" value={type} onChange={(e) => setType(e.target.value)}>{FORMATS.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select>
        </label>
        <button onClick={onClose}>Close</button>
        <button className="primary inline-flex items-center justify-center gap-1.5" disabled={!picture || !width} onClick={save}><Icon name="download" /> Save poster</button>
      </div>
    </Dialog>
  );
}
