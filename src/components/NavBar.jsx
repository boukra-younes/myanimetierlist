import { useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { PATHS } from '../lib/route.js';
import Icon from './Icon.jsx';
import AvatarMenu from './Avatar.jsx';
import logoDark from '../logos/MyAnimeTierList-Midnight-Neon.svg';
import logoLight from '../logos/MyAnimeTierList-Classic-Violet.svg';
import logoIcon from '../logos/MyAnimeTierList-Classic-Violet-icon.svg';

// The sections in order. `extra` ones sit behind More on phones.
const SECTIONS = [
  ['editor', 'Editor'], ['library', 'Library'], ['stats', 'Statistics', true], ['foryou', 'For you'],
  ['discover', 'Discover'], ['seasonal', 'Seasonal', true], ['play', 'Play', true],
];
const EXTRA = [...SECTIONS.filter(([, , extra]) => extra).map(([view]) => view), 'profile'];

// Wide windows: a floating bar as wide as the page: logo, sections in the middle, account. Phones: tabs along the bottom edge.
const NAV = [
  '[grid-area:nav] z-[4] border-line',
  'tab:sticky tab:top-2.5 tab:mt-3.5 tab:grid tab:w-[calc(100%-32px)] tab:max-w-[1248px] tab:grid-cols-[1fr_auto_1fr] tab:items-center tab:justify-self-center tab:rounded-full tab:border tab:bg-[color-mix(in_srgb,var(--surface)_88%,transparent)] tab:p-1.5 tab:shadow-card tab:backdrop-blur-[18px]',
  'max-tab:fixed max-tab:inset-x-0 max-tab:bottom-0 max-tab:border-t max-tab:bg-surface max-tab:px-[max(4px,env(safe-area-inset-left))] max-tab:pt-1.5 max-tab:pb-[calc(6px+env(safe-area-inset-bottom))]',
].join(' ');
const TAB = [
  'group relative z-1 flex items-center whitespace-nowrap border-0 bg-transparent font-semibold text-muted no-underline transition-colors duration-150 current:text-accent active:scale-[.97]',
  'tab:min-h-[38px] tab:gap-[7px] tab:rounded-full tab:px-[13px] tab:py-1.5 tab:text-[.92rem] tab:hover:text-fg tab:hover:not-aria-[current=page]:bg-raised tab:hover:current:text-accent tab:max-wide:[&>.ic]:hidden',
  'max-tab:min-h-[50px] max-tab:min-w-0 max-tab:flex-1 max-tab:basis-0 max-tab:flex-col max-tab:justify-center max-tab:gap-[3px] max-tab:rounded-[14px] max-tab:p-0 max-tab:text-[.7rem]',
  'max-tab:[&>.ic]:grid max-tab:[&>.ic]:h-[30px] max-tab:[&>.ic]:w-14 max-tab:[&>.ic]:place-items-center max-tab:[&_svg]:size-[22px]',
].join(' ');
// The tinted pill behind the open section; it slides to the next one. On phones it sits behind the icon only.
const PILL = 'pointer-events-none absolute left-0 rounded-full bg-[color-mix(in_srgb,var(--accent)_15%,transparent)] tab:inset-y-0 tab:w-(--w) tab:translate-x-(--x) max-tab:top-0 max-tab:h-[30px] max-tab:w-14 max-tab:translate-x-[calc(var(--x)+(var(--w)-56px)/2)]';
const NEW_DOT = 'absolute size-[7px] rounded-full bg-accent tab:top-[7px] tab:right-[5px] max-tab:top-0.5 max-tab:left-[calc(50%+8px)]';

export default function NavBar({ view, onView, onMore, onEarly, news, account }) {
  const row = useRef(null);
  const [spot, setSpot] = useState(null); // where the open section's button is; null when none is in the bar
  const [moving, setMoving] = useState(false); // no slide for the first placement
  useLayoutEffect(() => {
    const el = row.current;
    const place = () => {
      const on = [...el.querySelectorAll("[aria-current='page']")].find((b) => b.offsetWidth);
      const next = on ? { '--x': `${on.offsetLeft}px`, '--w': `${on.offsetWidth}px` } : null;
      setSpot((now) => (now?.['--x'] === next?.['--x'] && now?.['--w'] === next?.['--w'] ? now : next));
    };
    place();
    const watcher = new ResizeObserver(place); // the window changes, or the font arrives
    watcher.observe(el);
    const frame = requestAnimationFrame(() => setMoving(true));
    return () => { watcher.disconnect(); cancelAnimationFrame(frame); };
  }, [view]);

  // Sections are links, so they can be opened in a new tab; "More" is a button that opens a menu.
  const tab = (key, label, { on, where = '', to, ...rest }) => {
    const As = to ? Link : 'button';
    return (
      <As key={key} to={to} className={`${TAB}${where}`} aria-current={on ? 'page' : undefined} onPointerEnter={() => onEarly(key)} onFocus={() => onEarly(key)} {...rest}>
        <Icon name={key} />{label}{key === 'discover' && news && <i className={NEW_DOT} aria-hidden="true" />}
      </As>
    );
  };
  const open = (key) => (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // a new tab or window: the browser's job
    e.preventDefault();
    onView(key);
  };
  return (
    <nav aria-label="Sections" className={NAV}>
      <span className="flex items-center pl-2.5 max-tab:hidden">
        <picture className="max-wide:hidden">
          <source srcSet={logoLight} media="(prefers-color-scheme: light)" />
          <img className="block h-8 w-auto" src={logoDark} alt="MyAnimeTierList" />
        </picture>
        <img className="hidden size-[30px] max-wide:block" src={logoIcon} alt="MyAnimeTierList" />
      </span>
      <div ref={row} className="relative flex tab:gap-0.5">
        {spot && <span className={`${PILL}${moving ? ' transition-[translate,width] duration-250 ease-(--ease) motion-reduce:transition-none' : ''}`} style={spot} aria-hidden="true" />}
        {SECTIONS.map(([key, label, extra]) => tab(key, label, { on: view === key, where: extra ? ' max-tab:hidden' : '', to: PATHS[key], onClick: open(key) }))}
        {tab('more', 'More', { on: EXTRA.includes(view), where: ' tab:hidden', 'aria-haspopup': 'dialog', onClick: onMore })}
      </div>
      <AvatarMenu className={`inline-flex justify-self-end rounded-full max-tab:hidden ${view === 'profile' ? 'outline-2 outline-offset-2 outline-accent' : ''}`} {...account} />
    </nav>
  );
}
