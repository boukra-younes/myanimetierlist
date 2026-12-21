// Tailwind class sets shared by several screens.

/** A small cover beside a title in a list. */
export const MINI = 'block flex-none w-9 aspect-[225/320] rounded-md overflow-hidden bg-raised [&_img]:size-full [&_img]:object-cover [&_img]:block';

/** The round "VS" badge between two choices. */
export const VERSUS = 'absolute left-1/2 -translate-x-1/2 -translate-y-1/2 grid place-items-center size-[46px] rounded-full bg-brand text-on-brand font-extrabold pointer-events-none';

/** A list row: cover, text, divider. */
export const LIST_ROW = 'flex items-center gap-2.5 py-1.5 border-b border-line';

/** An answer button once it is marked right or wrong. */
export const RIGHT = 'border-ok bg-ok/16';
export const WRONG = 'border-danger bg-danger/14';

/** A boxed card in a show's details, and its small heading. `d-label` and `d-section` stay as markers other rules look for. */
export const CARD = 'grid gap-3 p-[18px] rounded-[18px] bg-[color-mix(in_srgb,var(--raised)_55%,transparent)] border border-line [&>.row]:m-0 [&_p]:m-0';
export const LABEL = 'd-label m-0 font-[Inter,system-ui,sans-serif] text-[.78rem] font-bold tracking-[.06em] uppercase text-muted';
export const SUB = 'mt-1 mb-0 text-[.85rem] font-semibold';
export const SECTION = 'd-section min-w-0 [&_p.muted]:m-0 empty:hidden [&_.timeline-wrap]:m-0 [&_.ep-ratings]:m-0 [&_.timeline]:mt-4 [&_h3:not(.d-label)]:text-[1rem] '
  + '[&_:is(.timeline-wrap>h3,.ep-head_h3)]:m-0 [&_:is(.timeline-wrap>h3,.ep-head_h3)]:font-[Inter,system-ui,sans-serif] [&_:is(.timeline-wrap>h3,.ep-head_h3)]:text-[.78rem]! [&_:is(.timeline-wrap>h3,.ep-head_h3)]:font-bold [&_:is(.timeline-wrap>h3,.ep-head_h3)]:tracking-[.06em] [&_:is(.timeline-wrap>h3,.ep-head_h3)]:uppercase [&_:is(.timeline-wrap>h3,.ep-head_h3)]:text-muted '
  + '[&_:is(.timeline-wrap>h3,.ep-head_h3)_.muted]:normal-case [&_:is(.timeline-wrap>h3,.ep-head_h3)_.muted]:tracking-normal [&_:is(.timeline-wrap>h3,.ep-head_h3)_.muted]:font-medium [&_:is(.timeline-wrap>h3,.ep-head_h3)_.muted]:text-[.85rem] [&_:is(.timeline-wrap>h3,.ep-head_h3)_.muted]:ml-1.5';
export const TAGS = 'flex flex-wrap gap-1.5 [&_.tag]:max-w-none [&_.tag.theme]:bg-transparent [&_.tag.theme]:border [&_.tag.theme]:border-dashed [&_.tag.theme]:border-line [&_.tag.theme]:font-medium';
export const LINK = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-line text-fg no-underline text-[.86rem] font-semibold hover:bg-raised [&_svg]:size-[.95em]';
