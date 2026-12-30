// A page on top of another (a show, a series, Settings, Share), with a way back.
import { useEffect, useRef } from 'react';
import Icon from './Icon.jsx';
import { PAGE_TITLE } from '../lib/ui.js';

/** `overlay`: the page draws its own heading, and the way back floats over it. `named`: the phone's top bar says the title. */
export default function DetailPage({ title, onBack, overlay = false, named = false, className = '', children }) {
  const ref = useRef(null);
  const back = useRef(onBack);
  back.current = onBack;
  useEffect(() => { document.title = `${title} · Anime Tier List`; }, [title]);
  useEffect(() => { ref.current.focus({ preventScroll: true }); }, []); // the keyboard starts here
  useEffect(() => { // Esc goes back, when nothing is open on top (an open dialog or menu takes it first)
    const onKey = (e) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.dlg, .avatar-menu') && !e.target.closest?.('input, select, textarea')) back.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <article ref={ref} tabIndex={-1} aria-label={title} className={`relative outline-none! ${className}`}>
      {overlay
        ? (
          <>
            <h1 className="sr-only">{title}</h1>
            <button className="max-tab:hidden absolute top-3.5 left-3.5 z-4 bg-black/45 text-white border-transparent backdrop-blur-[8px]" onClick={onBack}><Icon name="left" /> Back</button>
          </>
        )
        : (
          <header className="mb-3 grid justify-items-start gap-2">
            <button className="max-tab:hidden" onClick={onBack}><Icon name="left" /> Back</button>
            <h1 className={`m-0 ${named ? PAGE_TITLE : ''}`}>{title}</h1>
          </header>
        )}
      {children}
    </article>
  );
}
