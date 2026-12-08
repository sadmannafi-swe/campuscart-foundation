import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link } from "@tanstack/react-router";
import { BadgeCheck, Store as StoreIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { storeCategoryLabel } from "@shared/universities";

interface FeaturedStore {
  id: string;
  name: string;
  category: string;
  category_other?: string | null;
}

/** px per second: steady and easy to read, not a crawl. */
const SPEED = 55;
/** card width (w-64 = 256px) + gap (10px) */
const CARD = 266;

/**
 * Featured stores sliding continuously right-to-left in a seamless loop. Pauses
 * while hovered, focused or touched. When every store already fits on screen the
 * row simply stands still (no repeated cards); with reduced motion it becomes a
 * plain scrollable row.
 */
export function FeaturedStoresMarquee({ stores }: { stores: FeaturedStore[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e?.contentRect.width ?? 0));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const slides = width > 0 && stores.length * CARD > width;
  const seconds = Math.round((stores.length * CARD) / SPEED);

  return (
    <div
      ref={box}
      className="store-marquee -mx-4 overflow-hidden px-4 sm:mx-0 sm:px-0"
      data-testid="featured-stores"
      data-sliding={slides ? "true" : "false"}
    >
      <div
        className={cn("flex w-max gap-2.5 pb-1", slides && "store-marquee-track pr-2.5")}
        style={{ "--marquee-duration": `${seconds}s` } as CSSProperties}
      >
        {stores.map((s) => (
          <StoreCard key={s.id} store={s} hidden={false} />
        ))}
        {/* a second, hidden copy makes the loop seamless */}
        {slides && stores.map((s) => <StoreCard key={`dup-${s.id}`} store={s} hidden />)}
      </div>
    </div>
  );
}

/** The marquee's height while the stores load (same card size), so nothing below jumps. */
export function FeaturedStoresSkeleton() {
  return (
    <div
      className="-mx-4 flex gap-2.5 overflow-hidden px-4 pb-1 sm:mx-0 sm:px-0"
      aria-hidden="true"
      data-testid="featured-stores-skeleton"
    >
      {Array.from({ length: 5 }).map((_, i) => (
        <div
          key={i}
          className="flex w-64 shrink-0 items-center gap-3 rounded-[16px] border border-border bg-surface p-2.5"
        >
          <Skeleton className="size-11 shrink-0 rounded-[12px]" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}

function StoreCard({ store, hidden }: { store: FeaturedStore; hidden: boolean }) {
  return (
    <Link
      to="/stores/$storeSlug"
      params={{ storeSlug: store.id }}
      aria-hidden={hidden || undefined}
      tabIndex={hidden ? -1 : undefined}
      data-copy={hidden ? "dup" : undefined}
      className="group flex w-64 shrink-0 items-center gap-3 rounded-[16px] border border-border bg-surface p-2.5 transition-shadow duration-200 hover:shadow-[var(--shadow-card-hover)]"
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-[12px] bg-ink text-ink-foreground transition-colors duration-200 group-hover:bg-bloom group-hover:text-bloom-foreground">
        <StoreIcon className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="flex items-center gap-1 text-sm font-medium">
          <span className="truncate">{store.name}</span>
          <BadgeCheck className="size-4 shrink-0 text-accent" aria-label="Featured store" />
        </span>
        <span className="block truncate text-xs text-muted-foreground">
          {storeCategoryLabel(store)}
        </span>
      </span>
    </Link>
  );
}
