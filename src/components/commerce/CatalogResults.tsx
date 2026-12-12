import type { ReactNode } from "react";
import { ProductGrid } from "@/components/commerce/ProductGrid";
import { LoadMoreButton } from "@/components/common/LoadMoreButton";
import { ErrorState, ProductGridSkeleton } from "@/components/common/StateBlocks";
import type { CatalogView } from "@/lib/liveCatalog";
import { cn } from "@/lib/utils";

/**
 * A catalogue view's listings: a skeleton on first load, an error with Retry, `empty`
 * when nothing matches, else the grid (dimmed while new filters load) and "Load more".
 */
export function CatalogResults({ catalog, empty }: { catalog: CatalogView; empty: ReactNode }) {
  if (catalog.isLoading) return <ProductGridSkeleton rows={2} />;
  if (catalog.isError && catalog.products.length === 0) {
    return (
      <ErrorState
        title="Couldn't load listings"
        description="Check your connection and try again."
        onRetry={catalog.retry}
      />
    );
  }
  if (catalog.products.length === 0) return <>{empty}</>;
  return (
    <>
      {/* Cards are h3s: give them a section heading under the page h1. */}
      <h2 className="sr-only">Listings</h2>
      <div
        className={cn("transition-opacity", catalog.isRefreshing && "opacity-60")}
        aria-busy={catalog.isRefreshing}
      >
        <ProductGrid products={catalog.products} priorityCount={4} />
      </div>
      <LoadMoreButton
        shown={catalog.products.length}
        total={catalog.total}
        hasMore={catalog.hasMore}
        loading={catalog.loadingMore}
        onLoadMore={catalog.loadMore}
      />
    </>
  );
}
