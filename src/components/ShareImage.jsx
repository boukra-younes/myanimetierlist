import { useEffect, useRef, useState } from 'react';
import Dialog from './Dialog.jsx';
import Icon from './Icon.jsx';
import { KINDS, THEMES, makeImage } from '../lib/tierImage.js';
import { saveFile } from '../lib/saveFile.js';
import { pref } from '../lib/storage.js';

/** Save the tier list as a picture, or its best shows as a wallpaper, in a colour theme. */
export default function ShareImage({ page = false, list, notify, onClose }) {
  const [kind, setKind] = useState(() => (KINDS[pref.get('image-kind')] ? pref.get('image-kind') : 'tiers'));
  const [theme, setTheme] = useState(() => (THEMES[pref.get('image-theme')] ? pref.get('image-theme') : 'midnight'));
  const [blob, setBlob] = useState(null);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState('Drawing…');
  const run = useRef(0);

  useEffect(() => {
    const mine = ++run.current;
    setBusy('Drawing…');
    makeImage(kind, list, theme, (done, total) => run.current === mine && setBusy(`Loading cover ${done} of ${total}…`))
      .then((b) => { if (run.current === mine) { setBlob(b); setBusy(''); } })
      .catch((e) => { if (run.current === mine) { setBusy(''); notify(e.message, true); } });
  }, [kind, theme, list, notify]);
  useEffect(() => {
    if (!blob) return undefined;
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);

  const choose = (setter, key, value) => { setter(value); pref.set(key, value); };
  const save = () => saveFile(blob, `${kind === 'tiers' ? 'tier-list' : `wallpaper-${kind}`}.png`).then((where) => where && notify(where), (e) => notify(e.message, true));

  const content = (
    <>
      <div className="row">
        <span className="segmented" role="group" aria-label="Picture">
          {Object.entries(KINDS).map(([key, { name }]) => <button key={key} aria-pressed={kind === key} onClick={() => choose(setKind, 'image-kind', key)}>{name}</button>)}
        </span>
      </div>
      <div className="flex flex-wrap gap-2 mt-0 mb-3" role="group" aria-label="Theme">
        {Object.entries(THEMES).map(([key, t]) => (
          <button key={key} className="inline-flex items-end justify-center min-w-[88px] h-12 py-1 px-2 border-2 border-transparent rounded-[14px] text-white [text-shadow:0_1px_3px_#0009] text-[.78rem] font-bold aria-pressed:border-accent aria-pressed:shadow-[0_0_0_2px_var(--surface),0_0_0_4px_var(--accent)]" aria-pressed={theme === key} title={t.name} aria-label={`${t.name} theme`} onClick={() => choose(setTheme, 'image-theme', key)}
            style={{ background: `linear-gradient(135deg, ${t.bg[0]}, ${t.bg[1]} 55%, ${t.bg[2]})`, ...(t.dark && { color: '#1d1b16', textShadow: 'none' }) }}><span>{t.name}</span></button>
        ))}
      </div>
      <div className={`grid place-items-center min-h-40 max-h-[52vh] mt-0 mb-3 overflow-hidden rounded-card bg-glass [&_img]:block [&_img]:max-w-full [&_img]:max-h-[52vh] [&_img]:object-contain ${page ? 'max-tab:max-h-[34vh] max-tab:[&_img]:max-h-[34vh]' : ''}`} aria-busy={!!busy}>
        {url && <img src={url} alt={`Preview of the ${KINDS[kind].name.toLowerCase()}`} />}
        {busy && <p className="muted" role="status">{busy}</p>}
      </div>
      <div className="row end">
        {!page && <button onClick={onClose}>Close</button>}
        <button className="primary" disabled={!blob || !!busy} onClick={save}><Icon name="download" /> Save image</button>
      </div>
    </>
  );
  return page ? content : <Dialog title="Save as image" onClose={onClose} className="w-[min(720px,calc(100%-24px))]">{content}</Dialog>;
}
