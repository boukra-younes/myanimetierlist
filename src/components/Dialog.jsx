import { useEffect, useRef } from 'react';
import Icon from './Icon.jsx';

// Native modal dialog: focus trap and Esc come for free; focus returns to the opener.
export default function Dialog({ title, onClose, className, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const opener = document.activeElement;
    ref.current.showModal();
    return () => opener?.focus?.();
  }, []);
  return (
    <dialog ref={ref} className={className} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-label={title}>
      <div className="dialog-body">
        <header><h2>{title}</h2><button onClick={onClose} aria-label="Close"><Icon name="x" /></button></header>
        {children}
      </div>
    </dialog>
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
