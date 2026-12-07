/**
 * Class names that decide where the home banner sits on the page. They are shared by
 * the React layout and the static first paint of the home page
 * (src/lib/homeFirstPaint.ts), so the banner is in exactly the same place before and
 * after the app starts. Change them here, not in the components.
 */

/** The page frame: room for the mobile bottom bar below the content. */
export const SITE_LAYOUT_CLASS =
  "flex min-h-screen flex-col overflow-x-hidden pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0";

/** At least a screen tall, so the footer always starts below the fold. */
export const SITE_MAIN_CLASS = "min-h-screen flex-1";

export const HEADER_CLASS =
  "sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur-md supports-backdrop-filter:bg-background/75";

/** The header's top row (logo, search on desktop, icons): a fixed height. */
export const HEADER_ROW_CLASS =
  "grid h-14 grid-cols-[auto_1fr_auto] items-center gap-3 lg:h-16 lg:gap-6";

/** Below lg the header has a second row: the search bar, always visible. */
export const HEADER_SEARCH_ROW_CLASS = "pb-2.5 lg:hidden";

/** The search bar (SearchBar.tsx). Its input sets the bar's height. */
export const SEARCH_BAR_CLASS = "relative w-full";
export const SEARCH_FIELD_CLASS =
  "sb-field relative flex items-center rounded-full border border-border bg-surface transition-[border-color,box-shadow] duration-200";
export const SEARCH_INPUT_CLASS =
  "h-10 w-full rounded-full bg-transparent pl-10 pr-24 text-base outline-none placeholder:text-muted-foreground md:text-sm";

/** The DIU home page's content column; the banner is its first child. */
export const HOME_PAGE_CLASS = "container-page space-y-5 pb-10 pt-3 sm:space-y-6 sm:pt-4";

/** The flag-shaped frame of the home banner (campus photo or event). */
export const HOME_BANNER_CLASS =
  "hero-banner relative block aspect-[16/5] overflow-hidden rounded-[18px] bg-muted sm:rounded-[22px] lg:aspect-[4/1]";
