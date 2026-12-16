import { promptInstall, useInstall } from '../lib/install.js';
import Icon from './Icon.jsx';

/** The Settings part about installing: a button where the browser allows one, else how to do it by hand. */
export default function InstallApp({ notify }) {
  const way = useInstall();
  if (way === 'installed') return <p className="muted">Installed on this device. It opens in its own window, like any app.</p>;
  if (way === 'prompt') {
    return (
      <div className="row">
        <button className="primary" onClick={async () => { if (await promptInstall()) notify?.('Installed'); }}><Icon name="download" /> Install app</button>
        <span className="muted">Its own icon and window, and it opens without a connection.</span>
      </div>
    );
  }
  if (way === 'ios') return <p>On iPhone or iPad: tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>.</p>;
  return <p className="muted">In Chrome or Edge, use Install in the address bar or the browser menu. In Safari on a Mac, use File, then Add to Dock.</p>;
}
