import { useEffect, useRef, useState } from 'react';
import { DENSITIES, STATUSES, STATUS_LABELS } from '../../shared/schema.js';
import { DEFAULT_STATUSES, isSynced } from '../lib/malSync.js';
import { BACKGROUNDS, RandomPick, Recent, Templates } from './BoardTools.jsx';
import Dialog, { Confirm } from './Dialog.jsx';
import DetailPage from './DetailPage.jsx';
import Alternatives from './Alternatives.jsx';
import Icon from './Icon.jsx';
import Importer from './Importer.jsx';
import InstallApp from './Install.jsx';
import { useInstall } from '../lib/install.js';
import Logins from './Logins.jsx';
import WidgetsSetting from './WidgetsSetting.jsx';
import YourData from './YourData.jsx';
import TabRow from './TabRow.jsx';
import { usePhone } from '../lib/usePhone.js';
import { alertsAvailable, scheduleEpisodeAlerts } from '../lib/native.js';

/** Phone notifications when a new episode of a show being watched comes out. Only the phone app can send them. */
function AlertsSetting({ on, onChange, notify }) {
  const [can, setCan] = useState(null);
  useEffect(() => { alertsAvailable().then(setCan); }, []);
  const turn = async (want) => {
    if (want) {
      const result = await scheduleEpisodeAlerts([], { ask: true }).catch(() => 'unavailable');
      if (result !== 'ok') return notify(result === 'denied' ? 'Notifications are off for this app. Turn them on in your phone’s settings first.' : 'Alerts are not available here', true);
    } else await scheduleEpisodeAlerts([]).catch(() => {}); // takes back the ones already planned
    onChange(want);
  };
  if (can === null) return null;
  if (!can) return <p className="muted">Alerts are sent by the MyAnimeTierList phone app. Here, new episodes show on the Currently watching shelf in the Editor.</p>;
  return (
    <>
      <label><input type="checkbox" checked={on} onChange={(e) => turn(e.target.checked)} /> Tell me when a new episode of a show I am watching comes out</label>
      <p className="muted">Planned two weeks ahead and refreshed each time you open the app. Only shows with the status Watching count.</p>
    </>
  );
}

/** Phones: the names of the sections in one line under the title, to jump to one. */
function Jump({ page }) {
  const row = useRef(null);
  const [names, setNames] = useState([]);
  const headings = () => [...row.current.parentElement.querySelectorAll(':scope > section > h3')];
  useEffect(() => { setNames(headings().map((h) => h.textContent)); }, []);
  const go = (i) => headings()[i].parentElement.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  return (
    <div ref={row} className={`sticky z-2 pb-2.5 ${page ? 'top-[calc(env(safe-area-inset-top)+50px)] -mx-(--edge) px-(--edge) pt-1 bg-bg' : 'top-[calc(env(safe-area-inset-top)+60px)] -mx-4 px-4 bg-surface'}`}>
      <TabRow label="Jump to a setting" className="flex flex-wrap gap-2">
        {names.map((name, i) => <button key={name} className="flex-none whitespace-nowrap px-3.5 text-[.85rem]" onClick={() => go(i)}>{name}</button>)}
      </TabRow>
    </div>
  );
}

// Phones: the title and the close button stay in place while the settings scroll under them.
const SECTIONS = '[&_section]:py-3.5 [&_section]:px-0 [&_section]:border-t [&_section]:border-line [&_.panel]:mt-2 [&_.panel]:mx-0 [&_.panel]:mb-0 [&_label]:inline-flex [&_label]:items-center [&_label]:gap-1.5 [&_label]:mt-0 [&_label]:mr-2.5 [&_label]:mb-1 [&_label]:ml-0 [&_label_input]:inline-block [&_label:not(.file)_input]:w-auto [&_label_input]:m-0';
const TICKS = 'max-tab:[&_input[type=checkbox]]:size-5! max-tab:[&_input[type=checkbox]]:flex-none max-tab:[&_input[type=checkbox]]:accent-accent';
const PAGE = `mx-auto w-full max-w-[680px] max-tab:[&_section]:scroll-mt-[calc(env(safe-area-inset-top)+104px)] ${SECTIONS} ${TICKS}`;
const PHONE = 'max-tab:[&_.dialog-body]:pt-0 max-tab:[&_.dialog-body>header]:sticky max-tab:[&_.dialog-body>header]:top-0 max-tab:[&_.dialog-body>header]:z-3 max-tab:[&_.dialog-body>header]:-mx-4 max-tab:[&_.dialog-body>header]:px-4 max-tab:[&_.dialog-body>header]:pt-[calc(env(safe-area-inset-top)+8px)] max-tab:[&_.dialog-body>header]:pb-2 max-tab:[&_.dialog-body>header]:bg-surface max-tab:[&_section]:scroll-mt-[calc(env(safe-area-inset-top)+114px)]';

/** A page of its own (/settings), where `onClose` goes back; over a fullscreen board, a dialog. */
export default function Settings({ page = false, alerts, onAlerts, ws, list, user, dispatch, act, setting, onImport, onReload, notify, onJump, onOpen, onClose, onSignIn, onLogout }) {
  const [clearing, setClearing] = useState(false);
  const [alternatives, setAlternatives] = useState(false);
  const install = useInstall();
  const phone = usePhone();
  const { settings } = list;
  const bg = settings.background ?? '';
  const statuses = settings.statuses ?? DEFAULT_STATUSES;
  const total = Object.keys(list.items).length;
  const removed = list.excluded?.length ?? 0;
  const toggle = (key, label) => <label><input type="checkbox" checked={settings[key]} onChange={(e) => setting({ [key]: e.target.checked })} /> {label}</label>;

  const Frame = page ? DetailPage : Dialog;
  const frame = page ? { onBack: onClose, named: true, className: PAGE } : { onClose, className: `${PHONE} ${SECTIONS} ${TICKS} full w-[min(680px,calc(100vw-24px))] max-tab:w-full` };
  const done = () => { if (!page) onClose(); }; // a dialog makes way; a page is left by going where it leads
  return (
    <Frame title="Settings" {...frame}>
      {phone && <Jump page={page} />}
      <section>
        <h3>Account</h3>
        <div className="row">
          <span>{user ? `Logged in as ${user.name}` : 'Not logged in'}</span>
          {user ? <button onClick={onLogout}>Log out</button> : <button onClick={onSignIn}>Log in</button>}
        </div>
        <Logins user={user} notify={notify} />
      </section>
      {install !== 'native' && (
        <section>
          <h3>App</h3>
          <InstallApp notify={notify} />
        </section>
      )}
      <section>
        <h3>Episode alerts</h3>
        <AlertsSetting on={alerts} onChange={onAlerts} notify={notify} />
      </section>
      <section>
        <h3>Widgets</h3>
        <WidgetsSetting notify={notify} />
      </section>
      <section>
        <h3>{user && !user.mal && user.ani ? 'Your list' : 'MyAnimeList'}</h3>
        <label><input type="checkbox" checked={isSynced(ws, list)} onChange={(e) => setting({ sync: e.target.checked })} /> Load my anime into “{list.title}” when the page opens</label>
        <fieldset className="row">
          <legend>Statuses to load</legend>
          {STATUSES.filter((s) => s !== 'plan_to_watch').map((s) => (
            <label key={s}><input type="checkbox" checked={statuses.includes(s)} onChange={(e) => setting({ statuses: e.target.checked ? [...statuses, s] : statuses.filter((x) => x !== s) })} /> {STATUS_LABELS[s]}</label>
          ))}
        </fieldset>
        <div className="row">
          {onReload && <button onClick={onReload}>Load now</button>}
          {removed > 0 && <button onClick={() => dispatch({ type: 'restoreRemoved', listId: list.id })}>Bring back {removed} removed</button>}
        </div>
        <p className="muted">Ranked shows never move. Shows you remove stay removed. Plan to Watch goes to “Saved for later”, never onto a board.</p>
        <Importer open={false} signedIn={!!user} onImport={onImport} notify={notify} />
      </section>
      <section>
        <h3>Display</h3>
        <div className="row">{toggle('titles', 'Show titles')}{toggle('scores', 'Show my scores')}</div>
        <span className="segmented" role="group" aria-label="Card size">
          {DENSITIES.map((d) => <button key={d} aria-pressed={settings.density === d} onClick={() => setting({ density: d })}>{d[0].toUpperCase() + d.slice(1)}</button>)}
        </span>
        <h4>Board background</h4>
        <div className="row">
          {Object.entries(BACKGROUNDS).map(([value, label]) => (
            <button key={value} className={bg === value ? 'primary' : ''} aria-pressed={bg === value} onClick={() => setting({ background: value })}>{label}</button>
          ))}
          <label>Custom <input type="color" value={bg.startsWith('#') ? bg : '#20233a'} onChange={(e) => setting({ background: e.target.value })} /></label>
        </div>
      </section>
      <section>
        <h3>Arrange</h3>
        <div className="row">
          <button onClick={() => { act({ type: 'autoFill' }); onClose(); }} disabled={!total}>Auto-fill from my scores</button>
          <button onClick={() => { act({ type: 'unrankAll' }); onClose(); }} disabled={!total}>Unrank all</button>
          <button className="danger" disabled={!total} onClick={() => setClearing(true)}>Clear list</button>
          <button disabled={!total} onClick={() => setAlternatives(true)}><Icon name="link" /> Alternative versions</button>
        </div>
        <p className="muted">Each of these can be undone. Alternative versions are remakes of the same show that you can count as one item.</p>
      </section>
      <YourData ws={ws} user={user} dispatch={dispatch} notify={notify} />
      <Templates list={list} templates={ws.templates} dispatch={dispatch} act={act} />
      <RandomPick key={list.id} list={list} onJump={(id) => { done(); onJump(id); }} />
      <Recent list={list} onOpen={(id) => { done(); onOpen(id); }} />
      {alternatives && <Alternatives list={list} act={act} onClose={() => setAlternatives(false)} />}
      {clearing && <Confirm title="Clear list?" message="Removes every anime that is not in a locked tier. You can undo this." action="Clear list" onClose={() => setClearing(false)} onConfirm={() => act({ type: 'clear' })} />}
    </Frame>
  );
}
