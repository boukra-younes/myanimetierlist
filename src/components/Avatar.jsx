import * as Menu from '@radix-ui/react-dropdown-menu';
import Icon from './Icon.jsx';
import { promptInstall, useInstall } from '../lib/install.js';

export const Face = ({ user }) => (
  <span className="face" aria-hidden="true">
    {user?.picture ? <img src={user.picture} alt="" referrerPolicy="no-referrer" /> : (user?.name?.[0]?.toUpperCase() ?? <Icon name="user" />)}
  </span>
);

const ITEM = 'flex min-h-[34px] cursor-pointer items-center rounded-lg px-3 py-1.5 text-[.85rem] outline-none data-[highlighted]:bg-raised';

// The account button and its menu (a Radix dropdown: arrow keys, Esc and a click outside all work).
export default function AvatarMenu({ user, className = 'inline-flex', onProfile, onSettings, onShortcuts, onLogout, onSignIn }) {
  const install = useInstall();
  const item = (label, run) => <Menu.Item className={ITEM} onSelect={run}>{label}</Menu.Item>;
  return (
    <span className={className}>
      <Menu.Root modal={false}>
        <Menu.Trigger asChild>
          <button className="avatar grid flex-none place-items-center rounded-full border-0 bg-transparent p-0 min-h-0" aria-label="Account"><Face user={user} /></button>
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content align="end" sideOffset={8}
            className="avatar-menu z-50 flex min-w-[200px] flex-col gap-1 rounded-card border border-line bg-surface p-2.5 text-fg shadow-card">
            <Menu.Label className="px-3 py-1 font-bold">{user?.name ?? 'Guest'}</Menu.Label>
            {item('Profile', onProfile)}
            {item('Settings', onSettings)}
            {item('Keyboard shortcuts', onShortcuts)}
            {install === 'prompt' && item('Install app', promptInstall)}
            {user ? item('Log out', onLogout) : item('Log in', onSignIn)}
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
    </span>
  );
}
