import { useEffect, useRef, useState } from 'react';
import * as RadixDialog from '@radix-ui/react-dialog';
import { openDialog } from '../lib/route.js';
import Icon from './Icon.jsx';

// A modal dialog from Radix: it traps focus, closes on Esc or a click outside, and gives focus back to the opener.
export default function Dialog({ title, onClose, className, children }) {
  // Many dialogs open from a shortcut or a card, not from a trigger Radix knows, so remember what had focus.
  const [opener] = useState(() => document.activeElement);
  // A fullscreen board only shows what is inside it, so the dialog goes there, and stays for as long as it is open.
  const [container] = useState(() => document.fullscreenElement ?? undefined);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => openDialog(() => close.current()), []); // Back closes it
  return (
    <RadixDialog.Root open onOpenChange={(open) => !open && onClose()}>
      <RadixDialog.Portal container={container}>
        <RadixDialog.Overlay className="dlg-overlay" />
        <RadixDialog.Content className={['dlg', className].filter(Boolean).join(' ')} aria-label={title} aria-describedby={undefined}
          onCloseAutoFocus={(e) => {
            const now = document.activeElement; // taken on purpose meanwhile, as by "Jump to it"? Then it stays there.
            if (now && now !== document.body && !now.contains(opener)) e.preventDefault();
            else if (opener?.isConnected) { e.preventDefault(); opener.focus(); }
          }}>
          <div className="dialog-body">
            <header>
              <RadixDialog.Title asChild><h2>{title}</h2></RadixDialog.Title>
              <RadixDialog.Close asChild><button aria-label="Close"><Icon name="x" /></button></RadixDialog.Close>
            </header>
            {children}
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

export function Confirm({ title, message, action, onConfirm, onClose }) {
  return (
    <Dialog title={title} onClose={onClose}>
      <p>{message}</p>
      <div className="row end">
        <button onClick={onClose}>Cancel</button>
        <button className="danger" onClick={() => { onConfirm(); onClose(); }}>{action}</button>
      </div>
    </Dialog>
  );
}
