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

/** Bar rows (charts.jsx Bars) on Statistics and Profile: a thin rounded track, and the label underlined when it can be clicked. */
export const BAR_ROWS = '[&_.bars_.bar-row]:grid-cols-[minmax(70px,140px)_minmax(0,1fr)_auto] max-[600px]:[&_.bars_.bar-row]:grid-cols-[minmax(60px,96px)_minmax(0,1fr)_auto] '
  + '[&_.bars_.bar-track]:h-2.5 [&_.bars_.bar-track]:bg-raised [&_.bars_.bar-track]:rounded-full [&_.bars_.bar-track]:overflow-hidden [&_.bars_.bar-track_i]:rounded-full [&_.bars_.bar-track_i]:min-w-0.5 '
  + '[&_.bars_button.bar-row:is(:hover,:focus-visible)_.bar-label]:text-accent [&_.bars_button.bar-row:is(:hover,:focus-visible)_.bar-label]:underline';

/** A row of posters with a caption under each; `strip` stays for tests. */
export const STRIP = 'strip list-none m-0 pt-0 px-0 pb-1 grid gap-3 [&_li]:m-0 [&_li]:flex [&_li]:flex-col [&_li]:gap-1 [&_li>button]:block [&_li>button]:w-full [&_li>button]:aspect-[225/320] [&_li>button]:p-0 [&_li>button]:rounded-xl [&_li>button]:overflow-hidden '
  + '[&_:is(img,.nocover)]:size-full [&_:is(img,.nocover)]:object-cover [&_progress]:w-full [&_progress]:h-1.5 [&_small]:text-muted [&_small]:text-[.75rem]';

/** A list of past results: small cover, then the title over a muted line. */
export const HALL = '[&_li]:flex [&_li]:items-center [&_li]:gap-3 [&_li]:py-1.5 [&_li]:border-b [&_li]:border-line [&_li>span:last-child]:grid [&_li>span:last-child]:min-w-0 [&_.muted]:text-[.8rem]';
