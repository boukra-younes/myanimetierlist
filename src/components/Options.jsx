import { usePhone } from '../lib/usePhone.js';
import Dialog from './Dialog.jsx';

const FIELDS = 'mt-3 grid grid-cols-2 gap-x-3 gap-y-3 items-end [&_label]:m-0 [&_label]:text-[.85rem] [&_label]:font-semibold [&_select]:w-full [&_select]:mt-1 [&_label.check]:col-span-full [&_label.check]:flex [&_label.check]:items-center [&_label.check]:gap-2.5 [&_label.check]:min-h-11 [&_label.check]:font-medium [&_label.check_input]:size-5 [&_label.check_input]:min-h-0 [&_label.check_input]:min-w-0 [&_label.check_input]:accent-accent [&_label.check_input]:m-0 [&>.link]:col-span-full [&>button]:px-2 [&>button]:text-[.85rem]';

/** Filters and options: a panel in the page on a wide window, a sheet from the bottom of the screen on a phone. */
export default function Options({ title = 'Filters', done = 'Done', onClose, className = '', children }) {
  const phone = usePhone();
  if (!phone) return <div className={`row panel ${className}`}>{children}</div>;
  return (
    <Dialog title={title} className="sheet" onClose={onClose}>
      <div className={`${FIELDS} ${className}`}>{children}</div>
      <SheetDone onClick={onClose}>{done}</SheetDone>
    </Dialog>
  );
}

/** A titled part of a sheet. */
export const SheetGroup = ({ title, children }) => (
  <section className="mt-4" aria-label={title}>
    <h3 className="m-0 mb-2 font-[Inter,system-ui,sans-serif] text-[.78rem] font-bold tracking-[.06em] uppercase text-muted">{title}</h3>
    {children}
  </section>
);
export const SheetFields = ({ className = '', children }) => <div className={`${FIELDS} mt-0! ${className}`}>{children}</div>;

/** The button that closes a sheet, always in reach at its bottom edge. */
export const SheetDone = ({ children, ...rest }) => (
  <div className="sticky bottom-0 z-1 -mx-4 -mb-4 mt-4 px-4 pt-2 pb-4 bg-surface">
    <button className="primary w-full min-h-12" {...rest}>{children}</button>
  </div>
);
