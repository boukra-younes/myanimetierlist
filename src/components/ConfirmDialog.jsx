import { useEffect, useId, useRef } from "react";

/** Accessible confirmation built on the native <dialog> (focus trap + Esc come for free). */
export default function ConfirmDialog({ open, title, children, confirmLabel = "Confirm", danger = false, onConfirm, onCancel }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={ref} className="dlg" aria-labelledby={titleId} onClose={() => open && onCancel()}>
      {open && (
        <div className="dlg-body">
          <h2 id={titleId}>{title}</h2>
          <div className="dlg-content">{children}</div>
          <div className="row dlg-actions">
            <button type="button" onClick={onCancel}>Cancel</button>
            <button type="button" className={danger ? "danger" : "primary"} onClick={onConfirm} autoFocus={!danger}>{confirmLabel}</button>
          </div>
        </div>
      )}
    </dialog>
  );
}
