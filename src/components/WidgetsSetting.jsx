import { useEffect, useState } from 'react';
import { WIDGETS, widgetPlugin } from '../lib/widgets.js';
import { isNativeApp } from '../lib/native.js';
import Icon from './Icon.jsx';

const ICONS = { watching: 'play', one: 'film', next: 'cards', both: 'library', episodes: 'seasonal', tiers: 'editor', discover: 'discover', stats: 'stats' };

/** Home-screen widgets of the Android app: what there is, and a button that puts one on the home screen. */
export default function WidgetsSetting({ notify }) {
  const [plugin, setPlugin] = useState(undefined);
  useEffect(() => { widgetPlugin().then((p) => setPlugin(() => p), () => setPlugin(null)); }, []);
  if (plugin === undefined) return null;
  if (!plugin) {
    return <p className="muted">{isNativeApp() && window.androidBridge
      ? 'Home-screen widgets need version 3.2 of the app or later.'
      : 'The Android app has home-screen widgets: count episodes, change a status and see your tiers without opening it.'}</p>;
  }
  const add = async (kind, name) => {
    const { ok } = await plugin.pin(kind).catch(() => ({}));
    if (!ok) notify(`Your home screen does not let apps add widgets. Hold an empty spot on it, choose Widgets, then Tier List, and pick “${name}”.`);
  };
  return (
    <>
      <ul className="plain grid grid-cols-2 max-tab:grid-cols-1 gap-2 m-0">
        {WIDGETS.map(([kind, name, about]) => (
          <li key={kind} className="m-0 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 p-2.5 rounded-xl border border-line">
            <span className="text-accent"><Icon name={ICONS[kind]} /></span>
            <span className="grid min-w-0"><strong>{name}</strong><span className="muted text-[.8rem] leading-snug">{about}</span></span>
            <button onClick={() => add(kind, name)} aria-label={`Add the widget ${name}`}>Add</button>
          </li>
        ))}
      </ul>
      <p className="muted">You can also hold an empty spot on your home screen and choose Widgets. Every widget can be made larger or smaller.</p>
    </>
  );
}
