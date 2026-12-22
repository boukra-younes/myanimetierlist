// Icons from lucide-react, looked up by the short names the app already uses.
// Decorative: visible text or an aria-label names the control.
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpDown, ArrowUpToLine, Bookmark, CalendarDays, ChartColumn, Check, ChevronLeft, ChevronRight, Clock, Copy,
  Download, Ellipsis, ExternalLink, Film, Flame, GalleryHorizontalEnd, GripVertical, Heart, Image, Info, Keyboard, Layers, LayoutGrid, Link, Maximize2,
  Minimize2, Play, Plus, Redo2, RefreshCw, Rows3, Search, Settings, Shuffle, SlidersHorizontal, Sofa, Sparkles, Star, Trophy, Undo2, User, X,
} from 'lucide-react';

const ICONS = {
  check: Check, x: X, heart: Heart, undo: Undo2, redo: Redo2, filters: SlidersHorizontal, info: Info, expand: Maximize2, shrink: Minimize2, gear: Settings, refresh: RefreshCw,
  star: Star, starOutline: Star, left: ArrowLeft, right: ArrowRight, up: ArrowUp, down: ArrowDown, chevronLeft: ChevronLeft,
  chevronRight: ChevronRight, sort: ArrowUpDown, similar: GalleryHorizontalEnd, external: ExternalLink, copy: Copy, user: User, cards: Layers,
  link: Link, fire: Flame, film: Film, trophy: Trophy, editor: Rows3, library: LayoutGrid, stats: ChartColumn, foryou: Sparkles,
  seasonal: CalendarDays, play: Play, lists: Bookmark, discover: Search, sofa: Sofa, image: Image, download: Download, more: Ellipsis, keys: Keyboard,
  plus: Plus, grip: GripVertical, shuffle: Shuffle, clock: Clock, top: ArrowUpToLine,
};
// Filled shapes, like the old solid icons, where an outline would read as "off".
const FILLED = new Set(['star', 'heart', 'play']);

export default function Icon({ name }) {
  const Shape = ICONS[name] ?? Info;
  return (
    <b className="ic" aria-hidden="true">
      <Shape width={17} height={17} strokeWidth={2.2} fill={FILLED.has(name) ? 'currentColor' : 'none'} />
    </b>
  );
}
