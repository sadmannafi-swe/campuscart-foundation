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
import { HOME_HEADING, homeHead } from "@/lib/seo";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  head: homeHead,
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
        {/* Also in the prerendered first paint (src/lib/homeFirstPaint.ts). */}
        <h1 className="sr-only">{HOME_HEADING}</h1>
        <HomeBanner event={event ?? null} />

        <ShortcutTiles />

        <HomeSection
          title="Featured Stores"
          action={
            <Link
              to="/stores"
              className="-my-0.5 inline-block py-0.5 text-sm font-medium text-muted-foreground hover:text-foreground"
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
            <ReservedEmpty placeholder={<FeaturedStoresSkeleton />}>
              Featured stores will appear here.
            </ReservedEmpty>
          )}
        </HomeSection>

        <HomeSection title="Featured Products">
          {featured.isLoading ? (
            <ProductGridSkeleton rows={1} />
          ) : featured.products.length > 0 ? (
            <ProductGrid products={featured.products} />
          ) : (
            <ReservedEmpty placeholder={<ProductGridSkeleton rows={1} />}>
              Featured products will appear here.{" "}
              <Link to="/products" search={{}} className="font-medium text-foreground underline">
                Browse all products
              </Link>
            </ReservedEmpty>
          )}
        </HomeSection>

        {event && event.products.length > 0 && (
          <HomeSection
            title={event.title}
            action={
              <Link
                to="/events/$eventId"
                params={{ eventId: event.id }}
                className="-my-0.5 inline-block py-0.5 text-sm font-medium text-muted-foreground hover:text-foreground"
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
              className="-my-0.5 inline-block py-0.5 text-sm font-medium text-muted-foreground hover:text-foreground"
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

        <AboutCampusCart />
      </div>
    </SiteLayout>
  );
}

/**
 * An empty section keeps the height its loading placeholder had, so the sections below
 * do not jump up when the list turns out to be empty (home page layout shift).
 */
function ReservedEmpty({ placeholder, children }: { placeholder: ReactNode; children: ReactNode }) {
  return (
    <div className="relative">
      <div className="invisible" aria-hidden="true" inert>
        {placeholder}
      </div>
      <p className="absolute inset-0 grid place-items-center rounded-[16px] border border-dashed border-border px-4 text-center text-sm text-muted-foreground">
        <span>{children}</span>
      </p>
    </div>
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

/**
 * What CampusCart is, in plain words, at the foot of the home page: for new visitors, and
 * for search engines, which read the page's visible text (the heading above is hidden
 * behind the banner). Facts only: what the site does today, and where.
 */
function AboutCampusCart() {
  return (
    <section aria-labelledby="about-campuscart" className="border-t border-border pt-6 text-sm">
      <h2 id="about-campuscart" className="font-display text-lg font-semibold text-foreground">
        About CampusCart
      </h2>
      <div className="mt-2 max-w-3xl space-y-2 text-muted-foreground">
        <p>
          CampusCart is the online marketplace for students of Daffodil International University
          (DIU) in Bangladesh. Shop from verified DIU student stores, or buy and sell used books,
          gadgets, fashion and hostel gear with other DIU students.
        </p>
        <p>
          Each store is run by a DIU student and checked by the CampusCart team before it opens.
          Prices are shown in taka (৳), and every seller sets their own delivery options, such as
          delivery to your hall or a pickup point on campus.
        </p>
        <p>
          Beyond the shop:{" "}
          <Link to="/preowned" className="underline underline-offset-2 hover:text-foreground">
            Pre-Owned
          </Link>{" "}
          for second-hand items,{" "}
          <Link to="/basha" className="underline underline-offset-2 hover:text-foreground">
            BashaLagbe
          </Link>{" "}
          for rooms and roommates near campus, and{" "}
          <Link to="/blood" className="underline underline-offset-2 hover:text-foreground">
            blood donation
          </Link>{" "}
          to find donors among DIU students. Have something to sell?{" "}
          <Link to="/sell" className="underline underline-offset-2 hover:text-foreground">
            Open your own store
          </Link>
          .
        </p>
      </div>
    </section>
  );
}
