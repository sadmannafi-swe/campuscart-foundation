import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { SiteLayout } from "@/components/layout/SiteLayout";
import { ShortcutTiles } from "@/components/home/ShortcutTiles";
import {
  FeaturedStoresMarquee,
  FeaturedStoresSkeleton,
} from "@/components/home/FeaturedStoresMarquee";
import { ProductRail } from "@/components/commerce/ProductRail";
import { ProductGrid } from "@/components/commerce/ProductGrid";
import { Button } from "@/components/ui/button";
import { EmptyState, ProductGridSkeleton } from "@/components/common/StateBlocks";
import { CATALOG_MAX_LIMIT } from "@shared/catalog";
import { useCatalog, useFeaturedLiveStores } from "@/lib/liveCatalog";
import { setMarketplace } from "@/lib/marketplace";
import { useActiveEvent, type HomeEvent } from "@/lib/events";
import {
  HERO_ALT,
  HERO_AVIF_SRCSET,
  HERO_FALLBACK,
  HERO_HEIGHT,
  HERO_PHOTO_CLASS,
  HERO_SIZES,
  HERO_WEBP_SRCSET,
  HERO_WIDTH,
} from "@/lib/heroImage";
import { FIRST_PAINT_ATTR } from "@/lib/homeFirstPaint";
import { HOME_BANNER_CLASS, HOME_PAGE_CLASS } from "@/lib/layoutClasses";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/diu")({
  head: () => ({
    meta: [
      { title: "DIU CampusCart — Your Campus. Your Marketplace." },
      {
        name: "description",
        content:
          "Buy and sell textbooks, electronics, hostel essentials and student services from verified DIU campus stores.",
      },
      { property: "og:title", content: "DIU CampusCart — Your Campus. Your Marketplace." },
      {
        property: "og:description",
        content:
          "The multi-vendor marketplace built for Daffodil International University students.",
      },
    ],
  }),
  component: HomePage,
});

/**
 * DIU marketplace home, in this order: banner (the admin's active event, or the
 * campus) · four shortcuts · featured stores (auto-sliding) · every featured product
 * (a grid, no swiping) · the event's products (only while an event is active) · all
 * products.
 */
function HomePage() {
  // Entering the DIU marketplace selects it for catalogue, chat and checkout.
  useEffect(() => setMarketplace("diu"), []);
  // When the visit started on the prerendered home page (src/lib/homeFirstPaint.ts), the
  // banner and logo skip their entrances. Coming back here later plays them again.
  useEffect(() => () => document.documentElement.removeAttribute(FIRST_PAINT_ATTR), []);
  const { data: event } = useActiveEvent("diu");
  // Two small pages instead of the whole catalogue: the featured listings (up to 60)
  // and the newest 24 for "All Products".
  const featured = useCatalog({ featured: true }, { university: "diu", limit: CATALOG_MAX_LIMIT });
  const latest = useCatalog({}, { university: "diu" });
  const { data: featuredStores = [], isLoading: loadingStores } = useFeaturedLiveStores("diu");

  return (
    <SiteLayout>
      <div className={HOME_PAGE_CLASS}>
        <HomeBanner event={event ?? null} />

        <ShortcutTiles />

        <HomeSection
          title="Featured Stores"
          action={
            <Link
              to="/stores"
              className="text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              All stores
            </Link>
          }
        >
          {/* While loading, placeholders the size of the real rows keep the page still. */}
          {loadingStores ? (
            <FeaturedStoresSkeleton />
          ) : featuredStores.length > 0 ? (
            <FeaturedStoresMarquee stores={featuredStores} />
          ) : (
            <p className="text-sm text-muted-foreground">Featured stores will appear here.</p>
          )}
        </HomeSection>

        <HomeSection title="Featured Products">
          {featured.isLoading ? (
            <ProductGridSkeleton rows={1} />
          ) : featured.products.length > 0 ? (
            <ProductGrid products={featured.products} />
          ) : (
            <p className="text-sm text-muted-foreground">Featured products will appear here.</p>
          )}
        </HomeSection>

        {event && event.products.length > 0 && (
          <HomeSection
            title={event.title}
            action={
              <Link
                to="/events/$eventId"
                params={{ eventId: event.id }}
                className="text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                View event
              </Link>
            }
          >
            <ProductRail products={event.products} />
          </HomeSection>
        )}

        <HomeSection
          title="All Products"
          action={
            <Link
              to="/products"
              search={{}}
              className="text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              View all
            </Link>
          }
        >
          {latest.isLoading ? (
            <ProductGridSkeleton rows={2} />
          ) : latest.products.length === 0 ? (
            <EmptyState
              title="No listings yet"
              description="Products from verified DIU sellers will show up here as soon as they're published."
              action={
                <Button asChild size="sm">
                  <Link to="/sell">Start selling</Link>
                </Button>
              }
            />
          ) : (
            <ProductGrid products={latest.products.slice(0, 24)} />
          )}
        </HomeSection>
      </div>
    </SiteLayout>
  );
}

function HomeSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section>
      <div className="mb-2.5 flex items-center justify-between gap-3">
        <h2 className="truncate font-display text-lg font-semibold tracking-[-0.015em] sm:text-xl">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/**
 * A small, flag-shaped banner: the active event (links to its page) or the DIU campus.
 * The campus photo also stands in while the event is loading, so the largest image on
 * the page never waits for the API (index.html starts downloading it with the HTML).
 */
function HomeBanner({ event }: { event: HomeEvent | null }) {
  // The campus version is also prerendered in diu.html (src/lib/homeFirstPaint.ts).
  if (!event)
    return (
      <div className={HOME_BANNER_CLASS}>
        <picture className="block size-full">
          <source type="image/avif" srcSet={HERO_AVIF_SRCSET} sizes={HERO_SIZES} />
          <source type="image/webp" srcSet={HERO_WEBP_SRCSET} sizes={HERO_SIZES} />
          <img
            src={HERO_FALLBACK}
            width={HERO_WIDTH}
            height={HERO_HEIGHT}
            alt={HERO_ALT}
            className={HERO_PHOTO_CLASS}
            fetchPriority="high"
          />
        </picture>
      </div>
    );
  return (
    <Link
      to="/events/$eventId"
      params={{ eventId: event.id }}
      className={cn(HOME_BANNER_CLASS, "group")}
      aria-label={`${event.title} — see the event`}
    >
      <img
        src={event.banner_url}
        alt=""
        className="hero-photo size-full object-cover"
        fetchPriority="high"
      />
    </Link>
  );
}
