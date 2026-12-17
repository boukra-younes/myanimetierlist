import { useEffect, useState } from 'react';
import { DENSITIES, STATUSES, STATUS_LABELS } from '../../shared/schema.js';
import { DEFAULT_STATUSES, isSynced } from '../lib/malSync.js';
import { BACKGROUNDS, RandomPick, Recent, Templates } from './BoardTools.jsx';
import Dialog, { Confirm } from './Dialog.jsx';
import Alternatives from './Alternatives.jsx';
import Icon from './Icon.jsx';
import Importer from './Importer.jsx';
import InstallApp from './Install.jsx';
import { useInstall } from '../lib/install.js';
import { anilistLoginUrl, setToken } from '../lib/anilistSync.js';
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
  if (!can) return <p className="muted">Alerts are sent by the Tier List phone app. Here, new episodes show on the Currently watching shelf in the Editor.</p>;
  return (
    <>
      <label><input type="checkbox" checked={on} onChange={(e) => turn(e.target.checked)} /> Tell me when a new episode of a show I am watching comes out</label>
      <p className="muted">Planned two weeks ahead and refreshed each time you open the app. Only shows with the status Watching count.</p>
    </>
  );
}

export default function Settings({ aniOn, onAni, alerts, onAlerts, ws, list, user, dispatch, act, setting, onImport, onReload, notify, onJump, onOpen, onClose, onSignIn, onLogout }) {
  const [clearing, setClearing] = useState(false);
  const [alternatives, setAlternatives] = useState(false);
  const install = useInstall();
  const { settings } = list;
  const bg = settings.background ?? '';
  const statuses = settings.statuses ?? DEFAULT_STATUSES;
  const total = Object.keys(list.items).length;
  const removed = list.excluded?.length ?? 0;
  const toggle = (key, label) => <label><input type="checkbox" checked={settings[key]} onChange={(e) => setting({ [key]: e.target.checked })} /> {label}</label>;

  return (
    <Dialog title="Settings" onClose={onClose} className="settings full">
      <section>
        <h3>Account</h3>
        <div className="row">
          <span>{user ? `Logged in as ${user.name}` : 'Not logged in'}</span>
          {user ? <button onClick={onLogout}>Log out</button> : <button onClick={onSignIn}>Log in</button>}
        </div>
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
        <h3>AniList</h3>
        {aniOn ? (
          <div className="row">
            <span>Connected. Status, score and episodes you change are also saved on AniList.</span>
            <button onClick={() => { setToken(''); onAni(false); }}>Disconnect</button>
          </div>
        ) : (
          <div className="row">
            <span>Also save my changes to AniList.</span>
            <button onClick={() => { location.href = anilistLoginUrl(); }}>Connect AniList</button>
          </div>
        )}
        <p className="muted">Removing a show is never copied to AniList. The login stays on this device.</p>
      </section>
      <section>
        <h3>MyAnimeList</h3>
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
        <div className="row">{toggle('titles', 'Show titles')}{toggle('scores', 'Show my MAL score')}</div>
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
      <Templates list={list} templates={ws.templates} dispatch={dispatch} act={act} />
      <RandomPick key={list.id} list={list} onJump={(id) => { onClose(); onJump(id); }} />
      <Recent list={list} onOpen={(id) => { onClose(); onOpen(id); }} />
      {alternatives && <Alternatives list={list} act={act} onClose={() => setAlternatives(false)} />}
      {clearing && <Confirm title="Clear list?" message="Removes every anime that is not in a locked tier. You can undo this." action="Clear list" onClose={() => setClearing(false)} onConfirm={() => act({ type: 'clear' })} />}
    </Dialog>
  );
}
