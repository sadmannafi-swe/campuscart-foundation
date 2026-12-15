import { usePopularSearches } from "@/lib/popularSearches";
import { useMemo, useState, useEffect } from "react";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { pageHead, staticHead } from "@/lib/seo";
import { CATEGORY_INTROS, categorySeo, STATIC_SEO } from "@shared/seo";
import { SlidersHorizontal, X } from "lucide-react";
import { SiteLayout } from "@/components/layout/SiteLayout";
import { BackButton } from "@/components/common/BackButton";
import { PageBreadcrumb } from "@/components/common/PageBreadcrumb";
import { CatalogResults } from "@/components/commerce/CatalogResults";
import { EmptyState } from "@/components/common/StateBlocks";
import { CategoryIcon } from "@/components/common/CategoryIcon";
import { SubcategoryChips } from "@/components/common/SubcategoryChips";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { categories } from "@/data/marketplace";
import type { Store } from "@/lib/types";
import { useCatalog, useCategoryCounts, useLiveStores } from "@/lib/liveCatalog";
import {
  sortOptions,
  ratingOptions,
  countActiveFilters,
  PRICE_MIN,
  PRICE_MAX,
  type SortKey,
} from "@/lib/catalog";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  AllResults,
  PreownedResults,
  SearchScopeTabs,
  StoreResults,
} from "@/components/modules/SearchScope";

interface ProductSearch {
  q?: string | undefined;
  category?: string | undefined;
  cats?: string[] | undefined;
  sub?: string | undefined;
  item?: string | undefined;
  stores?: string[] | undefined;
  min?: number | undefined;
  max?: number | undefined;
  rating?: number | undefined;
  instock?: boolean | undefined;
  sort?: SortKey | undefined;
  /** Search scope: Marketplace (default), Pre-Owned only, stores, or products mixed. */
  scope?: "preowned" | "store" | "all" | undefined;
  /** Store scope: category filter. */
  storecat?: string | undefined;
}

const toStringArray = (value: unknown): string[] | undefined => {
  if (Array.isArray(value)) {
    const list = value.filter((v): v is string => typeof v === "string");
    return list.length ? list : undefined;
  }
  if (typeof value === "string" && value) return [value];
  return undefined;
};

const toNumber = (value: unknown): number | undefined => {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) ? n : undefined;
};

export const Route = createFileRoute("/products/")({
  validateSearch: (search: Record<string, unknown>): ProductSearch => ({
    q: typeof search["q"] === "string" && search["q"] ? search["q"] : undefined,
    category: typeof search["category"] === "string" ? search["category"] : undefined,
    cats: toStringArray(search["cats"]),
    sub: typeof search["sub"] === "string" && search["sub"] ? search["sub"] : undefined,
    item: typeof search["item"] === "string" && search["item"] ? search["item"] : undefined,
    stores: toStringArray(search["stores"]),
    min: toNumber(search["min"]),
    max: toNumber(search["max"]),
    rating: toNumber(search["rating"]),
    instock: search["instock"] === true || search["instock"] === "true" ? true : undefined,
    sort: sortOptions.some((o) => o.value === search["sort"])
      ? (search["sort"] as SortKey)
      : undefined,
    scope:
      search["scope"] === "preowned" || search["scope"] === "store" || search["scope"] === "all"
        ? search["scope"]
        : undefined,
    storecat: typeof search["storecat"] === "string" ? search["storecat"] : undefined,
  }),
  // A category has its own page: /products?category=<slug>. Other filters and sorting
  // point to it (or to /products); searches stay out of search results.
  head: ({ match }) => {
    const { q, category } = match.search;
    if (q)
      return pageHead({
        ...STATIC_SEO["/products"]!,
        title: `Search results for “${q.slice(0, 60)}” — DIU CampusCart`,
        noindex: true,
      });
    const seo = category ? categorySeo(category) : null;
    return seo ? pageHead(seo) : staticHead("/products");
  },
  component: ProductsPage,
});

function ProductsPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/products/" });

  const scope = search.q ? (search.scope ?? "marketplace") : "marketplace";
  // Filtered, sorted and counted by the API, a page at a time.
  const catalog = useCatalog(search, { enabled: scope === "marketplace" });
  const counts = useCategoryCounts();
  const { stores } = useLiveStores();
  const searching = !!search.q;
  const activeCategory = categories.find((c) => c.slug === search.category);
  const activeCount = countActiveFilters(search);

  const selectedCats = useMemo(
    () => [...(search.cats ?? []), ...(search.category ? [search.category] : [])],
    [search.cats, search.category],
  );
  const selectedStores = search.stores ?? [];

  const setSort = (sort: SortKey) => navigate({ search: (prev) => ({ ...prev, sort }) });

  const toggleCategory = (slug: string) => {
    const next = selectedCats.includes(slug)
      ? selectedCats.filter((s) => s !== slug)
      : [...selectedCats, slug];
    navigate({
      search: (prev) => ({
        ...prev,
        category: undefined,
        cats: next.length ? next : undefined,
        sub: undefined,
        item: undefined,
      }),
    });
  };

  const toggleStore = (id: string) => {
    const next = selectedStores.includes(id)
      ? selectedStores.filter((s) => s !== id)
      : [...selectedStores, id];
    navigate({ search: (prev) => ({ ...prev, stores: next.length ? next : undefined }) });
  };

  const setRating = (value: number) =>
    navigate({ search: (prev) => ({ ...prev, rating: value > 0 ? value : undefined }) });

  const setInStock = (value: boolean) =>
    navigate({ search: (prev) => ({ ...prev, instock: value ? true : undefined }) });

  const setPrice = (min: number, max: number) =>
    navigate({
      search: (prev) => ({
        ...prev,
        min: min > PRICE_MIN ? min : undefined,
        max: max < PRICE_MAX ? max : undefined,
      }),
    });

  const resetFilters = () =>
    navigate({ search: (prev) => ({ q: prev.q, sort: prev.sort, scope: prev.scope }) });

  const filters = (
    <FilterPanel
      selectedCats={selectedCats}
      selectedStores={selectedStores}
      stores={stores}
      counts={counts}
      min={search.min ?? PRICE_MIN}
      max={search.max ?? PRICE_MAX}
      rating={search.rating ?? 0}
      instock={search.instock ?? false}
      onToggleCategory={toggleCategory}
      onToggleStore={toggleStore}
      onPrice={setPrice}
      onRating={setRating}
      onInStock={setInStock}
    />
  );

  return (
    <SiteLayout>
      <div className="container-page py-5">
        {/* A search: the tabs come first, right under the search bar — no back button,
            breadcrumb or other navigation between the search and its results. */}
        {searching ? (
          <SearchScopeTabs
            value={scope}
            onChange={(next) =>
              void navigate({
                search: (prev) => ({ ...prev, scope: next === "marketplace" ? undefined : next }),
                replace: true,
              })
            }
          />
        ) : (
          <>
            <BackButton className="mb-3" />
            <PageBreadcrumb
              items={[
                { label: "Home", to: "/" },
                { label: "Search", to: "/products" },
                ...(activeCategory ? [{ label: activeCategory.name }] : []),
              ]}
            />
          </>
        )}

        <div
          className={cn(
            "grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center",
            searching ? "mt-3" : "mt-4",
          )}
        >
          <div className="min-w-0">
            <h1
              className={cn(
                "font-semibold",
                searching ? "truncate text-lg sm:text-xl" : "text-xl sm:text-2xl",
              )}
            >
              {search.q
                ? `Results for “${search.q}”`
                : activeCategory
                  ? activeCategory.name
                  : "All products"}
            </h1>
            {!search.q && activeCategory && CATEGORY_INTROS[activeCategory.slug] && (
              <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                {CATEGORY_INTROS[activeCategory.slug]}
              </p>
            )}
            {/* No count when the listings failed to load: "0 found" would be wrong. */}
            {scope === "marketplace" && !(catalog.isError && catalog.products.length === 0) && (
              <p className="mt-0.5 text-sm text-muted-foreground" aria-live="polite">
                {catalog.isLoading
                  ? "Searching…"
                  : `${catalog.total} ${catalog.total === 1 ? "listing" : "listings"} found`}
              </p>
            )}
          </div>

          <div
            className={cn(
              "flex items-center gap-2",
              (scope === "preowned" || scope === "store") && "hidden",
            )}
          >
            <Sheet>
              <SheetTrigger asChild>
                <Button
                  variant="outline"
                  className={cn("lg:hidden", scope !== "marketplace" && "hidden")}
                >
                  <SlidersHorizontal /> Filter
                  {activeCount > 0 && (
                    <span className="ml-1 rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">
                      {activeCount}
                    </span>
                  )}
                </Button>
              </SheetTrigger>
              <SheetContent side="bottom" className="max-h-[88vh] rounded-t-2xl p-0">
                <SheetHeader className="border-b border-border px-4 py-3">
                  <SheetTitle className="text-left text-sm font-semibold">Filter</SheetTitle>
                </SheetHeader>
                <div className="max-h-[60vh] overflow-y-auto px-4 py-4">{filters}</div>
                <div className="sticky bottom-0 flex gap-2 border-t border-border bg-surface px-4 py-3">
                  <Button variant="outline" className="flex-1" onClick={resetFilters}>
                    Reset
                  </Button>
                  <SheetTrigger asChild>
                    <Button className="flex-1">Apply Filters</Button>
                  </SheetTrigger>
                </div>
              </SheetContent>
            </Sheet>

            <Select value={search.sort ?? "relevance"} onValueChange={(v) => setSort(v as SortKey)}>
              <SelectTrigger className="w-44" aria-label="Sort products">
                <SelectValue placeholder="Sort by" />
              </SelectTrigger>
              <SelectContent>
                {sortOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {scope === "preowned" ? (
          <PreownedResults q={search.q ?? ""} />
        ) : scope === "store" ? (
          <StoreResults
            q={search.q ?? ""}
            category={search.storecat}
            onCategory={(storecat) =>
              void navigate({ search: (prev) => ({ ...prev, storecat }), replace: true })
            }
          />
        ) : scope === "all" ? (
          <AllResults q={search.q ?? ""} sort={search.sort} />
        ) : (
          <>
            {selectedCats.length === 1 && (
              <SubcategoryChips
                className="mt-3"
                category={selectedCats[0]!}
                sub={search.sub}
                item={search.item}
                onChange={(next) =>
                  void navigate({ search: (prev) => ({ ...prev, ...next }), replace: true })
                }
              />
            )}
            {activeCount > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {selectedCats.map((slug) => (
                  <Badge key={slug} variant="secondary" className="gap-1 py-1">
                    {categories.find((c) => c.slug === slug)?.name ?? slug}
                    <button
                      type="button"
                      aria-label="Remove category filter"
                      onClick={() => toggleCategory(slug)}
                      className="-my-1.5 -mr-1.5 cursor-pointer rounded-full p-1.5"
                    >
                      <X className="size-3" />
                    </button>
                  </Badge>
                ))}
                {selectedStores.map((id) => (
                  <Badge key={id} variant="secondary" className="gap-1 py-1">
                    {stores.find((s) => s.id === id)?.name ?? id}
                    <button
                      type="button"
                      aria-label="Remove store filter"
                      onClick={() => toggleStore(id)}
                      className="cursor-pointer"
                    >
                      <X className="size-3" />
                    </button>
                  </Badge>
                ))}
                {search.rating ? (
                  <Badge variant="secondary" className="py-1">
                    {search.rating}★ & above
                  </Badge>
                ) : null}
                {search.instock ? (
                  <Badge variant="secondary" className="py-1">
                    In stock only
                  </Badge>
                ) : null}
                {(search.min !== undefined || search.max !== undefined) && (
                  <Badge variant="secondary" className="py-1">
                    {formatPrice(search.min ?? PRICE_MIN)} — {formatPrice(search.max ?? PRICE_MAX)}
                  </Badge>
                )}
                <Button variant="ghost" size="sm" onClick={resetFilters}>
                  Clear all
                </Button>
              </div>
            )}

            <div className="mt-5 grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
              <aside className="hidden lg:block">
                <div className="card-surface sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-sm font-semibold">Filter</h2>
                    {activeCount > 0 && (
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="cursor-pointer text-xs font-semibold text-primary hover:underline"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  {filters}
                </div>
              </aside>

              <div className="min-w-0">
                <CatalogResults
                  catalog={catalog}
                  empty={
                    <NoResults q={search.q} filtered={activeCount > 0} onClear={resetFilters} />
                  }
                />
              </div>
            </div>
          </>
        )}
      </div>
    </SiteLayout>
  );
}

function FilterPanel({
  selectedCats,
  selectedStores,
  stores,
  counts,
  min,
  max,
  rating,
  instock,
  onToggleCategory,
  onToggleStore,
  onPrice,
  onRating,
  onInStock,
}: {
  selectedCats: string[];
  selectedStores: string[];
  stores: Store[];
  /** Live listings per category slug. */
  counts: Record<string, number>;
  min: number;
  max: number;
  rating: number;
  instock: boolean;
  onToggleCategory: (slug: string) => void;
  onToggleStore: (id: string) => void;
  onPrice: (min: number, max: number) => void;
  onRating: (value: number) => void;
  onInStock: (value: boolean) => void;
}) {
  const [range, setRange] = useState<[number, number]>([min, max]);
  useEffect(() => setRange([min, max]), [min, max]);

  return (
    <div className="space-y-5">
      <section>
        <h3 className="mb-2 text-xs font-semibold text-muted-foreground">Category</h3>
        <ul className="space-y-1">
          {categories.map((category) => (
            <li key={category.id}>
              <label
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-muted",
                  selectedCats.includes(category.slug) && "bg-primary-soft text-primary",
                )}
              >
                <Checkbox
                  checked={selectedCats.includes(category.slug)}
                  onCheckedChange={() => onToggleCategory(category.slug)}
                />
                <CategoryIcon name={category.icon} className="size-4" />
                <span className="flex-1 truncate">{category.name}</span>
                <span className="text-xs text-muted-foreground">{counts[category.slug] ?? 0}</span>
              </label>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3 className="mb-2 text-xs font-semibold text-muted-foreground">Price Range</h3>
        <Slider
          value={range}
          min={PRICE_MIN}
          max={PRICE_MAX}
          step={100}
          minStepsBetweenThumbs={1}
          onValueChange={(v) => setRange([v[0] ?? PRICE_MIN, v[1] ?? PRICE_MAX])}
          onValueCommit={(v) => onPrice(v[0] ?? PRICE_MIN, v[1] ?? PRICE_MAX)}
          aria-label="Price range"
        />
        <div className="mt-3 flex items-center gap-2">
          <Input
            type="number"
            inputMode="numeric"
            value={range[0]}
            aria-label="Minimum price"
            onChange={(e) => setRange([Number(e.target.value), range[1]])}
            onBlur={() => onPrice(range[0], range[1])}
            className="h-9"
          />
          <span className="text-muted-foreground">—</span>
          <Input
            type="number"
            inputMode="numeric"
            value={range[1]}
            aria-label="Maximum price"
            onChange={(e) => setRange([range[0], Number(e.target.value)])}
            onBlur={() => onPrice(range[0], range[1])}
            className="h-9"
          />
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-xs font-semibold text-muted-foreground">Rating</h3>
        <div className="space-y-1">
          {ratingOptions.map((option) => (
            <label
              key={option.value}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-muted",
                rating === option.value && "bg-primary-soft font-semibold text-primary",
              )}
            >
              <input
                type="radio"
                name="rating-filter"
                className="accent-primary"
                checked={rating === option.value}
                onChange={() => onRating(option.value)}
              />
              {option.label}
            </label>
          ))}
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-xs font-semibold text-muted-foreground">Store</h3>
        <ul className="max-h-52 space-y-1 overflow-y-auto pr-1">
          {stores.map((store) => (
            <li key={store.id}>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-muted">
                <Checkbox
                  checked={selectedStores.includes(store.id)}
                  onCheckedChange={() => onToggleStore(store.id)}
                />
                <span className="flex-1 truncate">{store.name}</span>
              </label>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3 className="mb-2 text-xs font-semibold text-muted-foreground">Availability</h3>
        <div className="flex items-center justify-between rounded-lg px-2 py-1.5">
          <Label htmlFor="instock-filter" className="cursor-pointer text-sm">
            In stock only
          </Label>
          <Switch id="instock-filter" checked={instock} onCheckedChange={onInStock} />
        </div>
      </section>
    </div>
  );
}

/**
 * Nothing matched: say what to try, and offer searches that do find listings (the
 * admin's popular searches), so a dead end always has a way forward.
 */
function NoResults({
  q,
  filtered,
  onClear,
}: {
  q: string | undefined;
  filtered: boolean;
  onClear: () => void;
}) {
  const popular = usePopularSearches().filter((t) => t.toLowerCase() !== q?.toLowerCase());
  return (
    <EmptyState
      title={q ? `No products found for “${q}”` : "No products found"}
      description={
        filtered
          ? "Nothing matched this search with the filters you chose. Try clearing the filters."
          : q
            ? "Try a shorter or more general word (e.g. “shoes” instead of a model name), or one of the searches below."
            : "Nothing matched these filters yet."
      }
      action={
        <div className="grid justify-items-center gap-4">
          <div className="flex flex-wrap justify-center gap-2">
            {filtered && (
              <Button variant="outline" onClick={onClear}>
                Clear filters
              </Button>
            )}
            <Button asChild variant={filtered ? "default" : "outline"}>
              <Link to="/products" search={{}}>
                Browse all products
              </Link>
            </Button>
          </div>
          {popular.length > 0 && (
            <div className="grid justify-items-center gap-2">
              <p className="text-xs font-medium text-muted-foreground">Popular searches</p>
              <ul className="flex max-w-md flex-wrap justify-center gap-2">
                {popular.slice(0, 8).map((term) => (
                  <li key={term}>
                    <Link
                      to="/products"
                      search={{ q: term }}
                      className="inline-flex rounded-full border border-border bg-surface px-3 py-1.5 text-sm transition-colors hover:border-primary/50 hover:bg-primary-soft"
                    >
                      {term}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      }
    />
  );
}
