import { createFileRoute } from "@tanstack/react-router";
import { canonical } from "@/lib/seo";
import { SiteLayout } from "@/components/layout/SiteLayout";
import { BackButton } from "@/components/common/BackButton";
import { PageBreadcrumb } from "@/components/common/PageBreadcrumb";
import { EmptyState } from "@/components/common/StateBlocks";
import { CatalogResults } from "@/components/commerce/CatalogResults";
import { useCatalog } from "@/lib/liveCatalog";

export const Route = createFileRoute("/offers")({
  head: () => ({
    meta: [
      { title: "Student Offers — DIU CampusCart" },
      {
        name: "description",
        content: "Discounted textbooks, gadgets and hostel kits from verified DIU campus stores.",
      },
      { property: "og:title", content: "Student Offers — DIU CampusCart" },
      { property: "og:description", content: "Live discounts from verified DIU campus stores." },
    ],
    links: [canonical("/offers")],
  }),
  component: OffersPage,
});

function OffersPage() {
  // Listings with a valid "was" price, newest first, a page at a time.
  const offers = useCatalog({ offers: true });
  return (
    <SiteLayout>
      <div className="container-page py-8">
        <BackButton className="mb-3" />
        <PageBreadcrumb items={[{ label: "Home", to: "/" }, { label: "Offers" }]} />
        <h1 className="text-2xl font-semibold sm:text-3xl">Student offers</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {offers.isLoading
            ? "Loading offers…"
            : `${offers.total} discounted listings, updated every semester week.`}
        </p>
        <div className="mt-8">
          <CatalogResults
            catalog={offers}
            empty={
              <EmptyState
                title="No offers right now"
                description="Discounted listings from campus sellers will appear here."
              />
            }
          />
        </div>
      </div>
    </SiteLayout>
  );
}
