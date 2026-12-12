import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { rankTexts } from "@shared/search";
import { ProductCard } from "@/components/commerce/ProductCard";
import { StoreCard } from "@/components/commerce/StoreCard";
import { EmptyState } from "@/components/common/StateBlocks";
import { PreOwnedCard } from "@/components/modules/preowned/PreOwnedCard";
import { Reveal } from "@/components/motion/Reveal";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { categories } from "@/data/marketplace";
import { liveProductFromApi, useLiveStores } from "@/lib/liveCatalog";
import { useMixedSearch, useScopedSearch, type SearchScope } from "@/lib/modules";
import { cn } from "@/lib/utils";

const scopes: { id: SearchScope; label: string }[] = [
  { id: "marketplace", label: "Marketplace" },
  { id: "preowned", label: "Pre-Owned" },
  { id: "store", label: "Store" },
  { id: "all", label: "All" },
];

const GRID =
  "grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6";

/** Where to search: one row of tabs right under the search bar. */
export function SearchScopeTabs({
  value,
  onChange,
  className,
}: {
  value: SearchScope;
  onChange: (scope: SearchScope) => void;
  className?: string;
}) {
  const index = scopes.findIndex((s) => s.id === value);
  return (
    <div
      role="tablist"
      aria-label="Search in"
      data-testid="search-scope-tabs"
      className={cn(
        "relative grid w-full grid-cols-4 rounded-full border border-border bg-surface p-1 sm:w-auto sm:max-w-md",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute inset-y-1 left-1 w-[calc((100%-8px)/4)] rounded-full transition-[transform,background-color] duration-500 ease-[var(--ease-bloom)]",
          value === "preowned" ? "bg-preowned" : "bg-ink",
        )}
        style={{ transform: `translateX(${index * 100}%)` }}
      />
      {scopes.map((s) => (
        <button
          key={s.id}
          role="tab"
          type="button"
          aria-selected={value === s.id}
          onClick={() => onChange(s.id)}
          className={cn(
            "relative z-10 cursor-pointer rounded-full px-2 py-1.5 text-xs font-medium transition-colors sm:px-4 sm:text-sm",
            value === s.id ? "text-white" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}

function GridSkeleton() {
  return (
    <div className={cn("mt-4", GRID)}>
      {Array.from({ length: 10 }, (_, i) => (
        <Skeleton key={i} className="aspect-[3/4] rounded-[16px]" />
      ))}
    </div>
  );
}

/** Pre-Owned only. */
export function PreownedResults({ q }: { q: string }) {
  const { data, isLoading, isError } = useScopedSearch(q, "preowned", !!q);
  if (isLoading) return <GridSkeleton />;
  if (isError || !data)
    return (
      <EmptyState className="mt-5" title="Search didn't work" description="Please try again." />
    );
  if (data.preowned.length === 0)
    return (
      <EmptyState
        className="mt-5"
        title="No Pre-Owned items match"
        action={
          <Link to="/preowned" className="text-sm underline decoration-preowned underline-offset-4">
            Browse Pre-Owned
          </Link>
        }
      />
    );
  return (
    <>
      <p className="mt-3 text-sm text-muted-foreground" aria-live="polite">
        {data.preowned.length} {data.preowned.length === 1 ? "item" : "items"} found
      </p>
      <div className={cn("mt-3", GRID)}>
        {data.preowned.map((l, i) => (
          <Reveal key={l.id} delay={(i % 5) * 60} className="h-full">
            <PreOwnedCard listing={l} className="h-full" />
          </Reveal>
        ))}
      </div>
    </>
  );
}

/** Marketplace and Pre-Owned products in one list (no stores), loaded a page at a time. */
export function AllResults({ q, sort }: { q: string; sort: string | undefined }) {
  const query = useMixedSearch(q, sort === "rating" ? undefined : sort, !!q);
  const items = useMemo(() => query.data?.pages.flatMap((p) => p.items ?? []) ?? [], [query.data]);
  if (query.isLoading) return <GridSkeleton />;
  if (query.isError && items.length === 0)
    return (
      <EmptyState className="mt-5" title="Search didn't work" description="Please try again." />
    );
  const total = query.data?.pages[0]?.total ?? 0;
  if (items.length === 0)
    return <EmptyState className="mt-5" title="Nothing matches" description="Try another word." />;
  return (
    <>
      <p className="mt-3 text-sm text-muted-foreground" aria-live="polite">
        {total} {total === 1 ? "result" : "results"} found
      </p>
      <div className={cn("mt-3", GRID)} data-testid="all-results">
        {items.map((item, i) => (
          <Reveal
            key={item.kind === "product" ? `p:${item.product.id}` : `u:${item.listing.id}`}
            delay={(i % 5) * 60}
            className="h-full"
          >
            {item.kind === "product" ? (
              <ProductCard product={liveProductFromApi(item.product)} className="h-full" />
            ) : (
              <PreOwnedCard listing={item.listing} className="h-full" />
            )}
          </Reveal>
        ))}
      </div>
      {query.hasNextPage && (
        <div className="mt-6 flex justify-center">
          <Button
            variant="outline"
            onClick={() => void query.fetchNextPage()}
            disabled={query.isFetchingNextPage}
          >
            {query.isFetchingNextPage && <Loader2 className="size-4 animate-spin" />}
            Load more
          </Button>
        </div>
      )}
    </>
  );
}

/**
 * Store search, over the marketplace's approved stores the page already has (no extra
 * request). A result opens the store itself.
 */
export function StoreResults({
  q,
  category,
  onCategory,
}: {
  q: string;
  category: string | undefined;
  onCategory: (slug: string | undefined) => void;
}) {
  const { stores, isLoading } = useLiveStores();
  const found = useMemo(() => {
    const inCategory = category ? stores.filter((s) => s.categorySlug === category) : stores;
    return rankTexts(q, inCategory, (s) => `${s.name} ${s.categoryName} ${s.description}`);
  }, [stores, q, category]);
  return (
    <>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {isLoading ? "Searching…" : `${found.length} ${found.length === 1 ? "store" : "stores"}`}
        </p>
        <Select
          value={category ?? "all"}
          onValueChange={(v) => onCategory(v === "all" ? undefined : v)}
        >
          <SelectTrigger className="w-48" aria-label="Store category">
            <SelectValue placeholder="All categories" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {categories.map((c) => (
              <SelectItem key={c.slug} value={c.slug}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {isLoading ? (
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-[72px] rounded-[16px]" />
          ))}
        </div>
      ) : found.length === 0 ? (
        <EmptyState
          className="mt-5"
          title="No stores match"
          action={
            <Link to="/stores" className="text-sm underline underline-offset-4">
              Browse all stores
            </Link>
          }
        />
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="store-results">
          {found.map((s) => (
            <StoreCard key={s.id} store={s} />
          ))}
        </div>
      )}
    </>
  );
}
