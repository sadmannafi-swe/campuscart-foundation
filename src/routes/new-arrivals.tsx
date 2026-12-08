import { createFileRoute } from "@tanstack/react-router";
import { canonical } from "@/lib/seo";
import { SiteLayout } from "@/components/layout/SiteLayout";
import { BackButton } from "@/components/common/BackButton";
import { PageBreadcrumb } from "@/components/common/PageBreadcrumb";
import { EmptyState } from "@/components/common/StateBlocks";
import { CatalogResults } from "@/components/commerce/CatalogResults";
import { useCatalog } from "@/lib/liveCatalog";

export const Route = createFileRoute("/new-arrivals")({
  head: () => ({
    meta: [
      { title: "New Arrivals — DIU CampusCart" },
      {
        name: "description",
        content: "The newest student listings on the DIU CampusCart marketplace.",
      },
      { property: "og:title", content: "New Arrivals — DIU CampusCart" },
      { property: "og:description", content: "Freshly listed products from DIU campus stores." },
    ],
    links: [canonical("/new-arrivals")],
  }),
  component: NewArrivalsPage,
});

function NewArrivalsPage() {
  // Every live listing, newest first, a page at a time.
  const items = useCatalog({ sort: "newest" });
  return (
    <SiteLayout>
      <div className="container-page py-8">
        <BackButton className="mb-3" />
        <PageBreadcrumb items={[{ label: "Home", to: "/" }, { label: "New arrivals" }]} />
        <h1 className="text-2xl font-semibold sm:text-3xl">New arrivals</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {items.isLoading
            ? "Loading listings…"
            : `${items.total} listings published recently by campus sellers.`}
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
