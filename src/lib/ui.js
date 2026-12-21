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
