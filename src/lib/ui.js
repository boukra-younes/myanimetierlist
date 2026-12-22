// Tailwind class sets shared by several screens.

/** The page's own heading. On phones the top bar already shows it, so there it is only for screen readers. */
export const PAGE_TITLE = 'max-tab:sr-only';

/** A row of choices: wraps on a wide window or with a mouse; on a touch phone one line to swipe, fading at the edge. */
export const TAB_ROW = 'tab-row max-tab:pointer-coarse:flex-nowrap max-tab:pointer-coarse:justify-start max-tab:pointer-coarse:overflow-x-auto max-tab:pointer-coarse:overscroll-x-contain max-tab:pointer-coarse:[scrollbar-width:none] max-tab:pointer-coarse:[&::-webkit-scrollbar]:hidden max-tab:pointer-coarse:-mx-3 max-tab:pointer-coarse:w-[calc(100%+24px)] max-tab:pointer-coarse:max-w-none! max-tab:pointer-coarse:pl-3 max-tab:pointer-coarse:pr-7 max-tab:pointer-coarse:[&>*]:flex-none max-tab:pointer-coarse:[mask-image:linear-gradient(90deg,#000_calc(100%-28px),transparent)] max-tab:pointer-coarse:[&.segmented]:rounded-none max-tab:pointer-coarse:[&.segmented]:border-transparent max-tab:pointer-coarse:[&.segmented]:bg-transparent';

/** Small round buttons holding only an icon, for phone toolbars. */
export const ICON_BUTTON = 'grid place-items-center size-11 min-w-0 p-0 rounded-full flex-none';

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

// Recommendation posters (For you, Seasonal, Discover): a card with the cover on top and actions in an even grid.
export const REC = 'rec @container flex flex-col gap-0 min-w-0 m-0 bg-surface border border-line rounded-[18px] overflow-hidden shadow-[0_4px_16px_rgb(0_0_0/.08)] [transition:transform_var(--fast),box-shadow_var(--fast)] hover:[transform:translateY(-3px)] hover:shadow-card';
export const REC_COVER = 'relative block w-full aspect-[225/320] p-0 border-0 rounded-none overflow-hidden [&_img]:size-full [&_img]:object-cover [&_img]:block [&_.nocover]:h-full [&_.match]:absolute [&_.match]:left-2 [&_.match]:top-2 [&_.ongoing~.match]:left-7 [&_.ongoing~.match]:top-[3px]';
export const MATCH = 'match bg-brand text-on-brand rounded-full py-px px-2.5 text-[.72rem] font-bold';
export const STORY = 'story absolute left-2 bottom-2 rounded-full py-px px-2.5 text-[.7rem] font-bold';
export const STORY_TONE = { side: 'bg-[#d28e05] text-[#17171a]', main: 'bg-[rgb(0_0_0/.78)] text-white' };
export const REC_TOOLS = 'absolute top-2 right-2 flex flex-col gap-1.5 [&_button]:size-[30px] [&_button]:min-h-0 [&_button]:p-0 [&_button]:border-0 [&_button]:rounded-full [&_button]:bg-[rgb(0_0_0/.65)] [&_button]:text-white [&_button]:text-[.9rem] [&_button]:leading-none [&_button:hover]:bg-accent [&_a]:size-[30px] [&_a]:grid [&_a]:place-items-center [&_a]:rounded-full [&_a]:bg-[rgb(0_0_0/.65)] [&_a]:text-white [&_a]:text-[.75rem] [&_a]:no-underline [&_a:hover]:bg-accent';
export const REC_BODY = 'flex flex-col gap-1 flex-1 pt-2.5 px-2.5 pb-3 min-w-0';
export const REC_TITLE = '[display:-webkit-box] [-webkit-line-clamp:2] [-webkit-box-orient:vertical] overflow-hidden leading-[1.3] min-h-[2.6em] text-[.9rem]!';
export const REC_META = 'muted text-[.74rem] whitespace-nowrap overflow-hidden text-ellipsis';
export const REC_WHY = 'text-[.75rem] text-accent [display:-webkit-box] [-webkit-line-clamp:2] [-webkit-box-orient:vertical] overflow-hidden min-h-[2.9em]';
export const REC_ACTIONS = 'grid grid-cols-2 @max-[230px]:grid-cols-1 gap-1.5 mt-auto pt-1 content-end items-center [&>*]:w-full [&>*]:min-h-8! [&>*]:text-[.75rem] [&>*]:py-1 [&>*]:px-1.5 [&>*]:text-center [&>*]:whitespace-nowrap [&>*]:overflow-hidden [&>*]:text-ellipsis [&>.tier-pick]:col-span-full [&>.tag]:col-span-full [&>:only-child]:col-span-full [&>.tag]:grid [&>.tag]:place-items-center [&_:is(button,select)]:text-[.72rem]! [&_:is(button,select)]:py-[3px]! [&_:is(button,select)]:px-[9px]! [&_:is(button,select)]:min-w-0 [&_:is(button,select)]:max-w-full';
export const REC_GRID = 'rec-grid list-none p-0 grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3.5 max-tab:grid-cols-3 max-tab:gap-2 max-tab:[&_li>div]:p-1.5 max-tab:[&_:is(h3,strong)]:text-[.8rem] max-tab:[&_:is(.muted,p)]:text-[.7rem] max-tab:[&_:is(button,select)]:text-[.72rem] max-tab:[&_:is(button,select)]:py-1 max-tab:[&_:is(button,select)]:px-1.5 max-tab:[&_:is(button,select)]:min-h-7';

// A shelf: a heading and a row of posters that scrolls sideways.
export const SHELF = 'shelf my-[26px]';
export const SHELF_HEAD = 'flex gap-1.5 items-end [&>div]:mr-auto [&_h2]:m-0 [&_p]:mt-0 [&_p]:mb-1 [&_p]:text-[.85rem] max-tab:[&>button]:hidden max-tab:pointer-fine:[&>button]:inline-flex';
export const SHELF_ROW = 'list-none m-0 pt-3.5 px-0.5 pb-3.5 flex gap-3.5 overflow-x-auto snap-x snap-proximity [&>li]:flex-[0_0_188px] [&>li]:snap-start [&>li.rec]:basis-[200px] max-tab:[&>li]:basis-[150px] max-tab:[&>li.rec]:basis-[164px]';
export const SHELF_GRID = 'list-none m-0 pt-3.5 px-0.5 pb-3.5 gap-3.5 grid grid-cols-[repeat(auto-fill,minmax(min(46%,188px),1fr))] overflow-visible';
