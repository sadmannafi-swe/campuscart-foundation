import { createFileRoute } from "@tanstack/react-router";
import { staticHead } from "@/lib/seo";
import { SiteLayout } from "@/components/layout/SiteLayout";
import { BackButton } from "@/components/common/BackButton";
import { PageBreadcrumb } from "@/components/common/PageBreadcrumb";
import { EmptyState } from "@/components/common/StateBlocks";
import { CatalogResults } from "@/components/commerce/CatalogResults";
import { useCatalog } from "@/lib/liveCatalog";
import { isNewListing, NEW_LISTING_DAYS } from "@shared/catalog";

export const Route = createFileRoute("/new-arrivals")({
  head: () => staticHead("/new-arrivals"),
  component: NewArrivalsPage,
});

function NewArrivalsPage() {
  // Only listings published in the last NEW_LISTING_DAYS days (filtered by the server),
  // newest first, a page at a time.
  const catalog = useCatalog({ sort: "newest", recent: true });
  // A listing that turned 3 days old after the page loaded drops out at once.
  const items = { ...catalog, products: catalog.products.filter((p) => isNewListing(p.createdAt)) };
  return (
    <SiteLayout>
      <div className="container-page py-8">
        <BackButton className="mb-3" />
        <PageBreadcrumb items={[{ label: "Home", to: "/" }, { label: "New arrivals" }]} />
        <h1 className="text-2xl font-semibold sm:text-3xl">New arrivals</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {items.isLoading
            ? "Loading listings…"
            : `${items.total} ${items.total === 1 ? "listing" : "listings"} published by campus sellers in the last ${NEW_LISTING_DAYS} days.`}
        </p>
        <div className="mt-8">
          <CatalogResults
            catalog={items}
            empty={
              <EmptyState
                title="No new listings yet"
                description="Fresh listings from campus sellers will appear here."
              />
            }
          />
        </div>
      </div>
    </SiteLayout>
  );
}
