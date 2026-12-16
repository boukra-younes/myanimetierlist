import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { promptInstall, useInstall } from '../lib/install.js';

export const Face = ({ user }) => (
  <span className="face" aria-hidden="true">
    {user?.picture ? <img src={user.picture} alt="" referrerPolicy="no-referrer" /> : (user?.name?.[0]?.toUpperCase() ?? <Icon name="user" />)}
  </span>
);

export default function AvatarMenu({ user, className, onProfile, onShortcuts, onLogout, onSignIn }) {
  const [open, setOpen] = useState(false);
  const install = useInstall();
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', away);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', away); };
  }, [open]);
  const item = (label, run) => <button onClick={() => { setOpen(false); run(); }}>{label}</button>;

  return (
    <span className={`avatar-wrap ${className}`} ref={ref}>
      <button className="avatar" aria-label="Account" aria-expanded={open} onClick={() => setOpen((o) => !o)}><Face user={user} /></button>
      {open && (
        <span className="avatar-menu">
          <strong>{user?.name ?? 'Guest'}</strong>
          {item('Profile', onProfile)}
          {item('Keyboard shortcuts', onShortcuts)}
          {install === 'prompt' && item('Install app', promptInstall)}
          {user ? item('Log out', onLogout) : item('Log in', onSignIn)}
        </span>
      )}
    </span>
  );
}
