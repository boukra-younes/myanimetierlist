import { useEffect, useId, useRef } from "react";

/** A native <dialog> shown for as long as it is mounted. */
export default function Modal({ title, children, onClose, className = "" }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    const opener = document.activeElement;
    if (d && !d.open) d.showModal();
    return () => { if (opener && opener.isConnected) opener.focus?.(); }; // give focus back to what opened the dialog
  }, []);
  return (
    <dialog ref={ref} className={`dlg ${className}`.trim()} aria-labelledby={titleId} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div className="dlg-body">
        <h2 id={titleId}>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}
