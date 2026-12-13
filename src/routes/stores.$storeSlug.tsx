import type { ReactNode } from "react";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { BadgeCheck, CalendarDays, Clock, MapPin, Package } from "lucide-react";
import { SiteLayout } from "@/components/layout/SiteLayout";
import { BackButton } from "@/components/common/BackButton";
import { PageBreadcrumb } from "@/components/common/PageBreadcrumb";
import { Rating } from "@/components/common/Rating";
import { StatusBadge } from "@/components/common/StatusBadge";
import { ProductGrid } from "@/components/commerce/ProductGrid";
import { LoadMoreButton } from "@/components/common/LoadMoreButton";
import { EmptyState, ErrorState } from "@/components/common/StateBlocks";
import { FollowButton } from "@/components/stores/FollowButton";
import { ComplaintButton } from "@/components/complaints/ComplaintButton";
import { useStoreFollow } from "@/lib/follows";
import { Badge } from "@/components/ui/badge";
import { StoreContact } from "@/components/stores/StoreContact";
import { thumbUrl } from "@/lib/uploads";
import { useImageFallback } from "@/lib/useImageFallback";
import type { StoreContactLinks } from "@shared/storeContact";
import { Loader2 } from "lucide-react";
import { loadLiveStore, useCatalog, useLiveStore } from "@/lib/liveCatalog";
import { liveStoreHead } from "@/lib/listingSeo";
import { NOINDEX } from "@/lib/seo";
import type { Product, Store } from "@/lib/types";
import { getProductsByStore, getStoreBySlug } from "@/data/marketplace";
import { storeCategoryLabel } from "@shared/universities";
import type { DeliveryTimeSettings } from "@shared/deliveryTime";
import { DeliveryEstimate } from "@/components/commerce/DeliveryEstimate";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const Route = createFileRoute("/stores/$storeSlug")({
  loader: async ({ params, context }) => {
    const store = getStoreBySlug(params.storeSlug);
    if (store) return { store, products: getProductsByStore(store.id), liveId: null, head: null };
    // Seller-created stores are addressed by their id. Loading the store before the page
    // renders gives the page the store's own title, description and canonical address.
    if (UUID_RE.test(params.storeSlug))
      return {
        store: null,
        products: [],
        liveId: params.storeSlug,
        head: liveStoreHead(await loadLiveStore(context.queryClient, params.storeSlug)),
      };
    throw notFound();
  },
  // While it loads: the page's own loading view at once, gone as soon as the store is in.
  pendingComponent: StorePending,
  pendingMs: 0,
  pendingMinMs: 0,
  // Out of the app's first download: the loader (with the API client) and the loading
  // view (with the site layout) come with the page's own code, as the page did.
  codeSplitGroupings: [
    ["loader"],
    ["component", "pendingComponent"],
    ["errorComponent"],
    ["notFoundComponent"],
  ],
  // Seller stores: built by the loader (head() is part of the app's first download).
  head: ({ loaderData }) => {
    if (loaderData?.head) return loaderData.head;
    // An unknown address (the loader found nothing) is unavailable.
    if (!loaderData?.store) return { meta: [{ title: "Store unavailable — CampusCart" }, NOINDEX] };
    const { store } = loaderData;
    return {
      meta: [
        { title: `${store.name} — DIU CampusCart` },
        { name: "description", content: store.description },
        { property: "og:title", content: `${store.name} — DIU CampusCart` },
        { property: "og:description", content: store.description },
      ],
    };
  },
  component: StoreDetailsPage,
});

function StoreDetailsPage() {
  const { store, products, liveId } = Route.useLoaderData();
  if (store) return <StoreView store={store} products={products} live={false} />;
  return <LiveStorePage id={liveId!} />;
}

function StorePending() {
  return (
    <SiteLayout>
      <div className="grid place-items-center py-20">
        <Loader2 className="size-6 animate-spin text-primary" />
      </div>
    </SiteLayout>
  );
}

function LiveStorePage({ id }: { id: string }) {
  // The store and its first page of listings load in parallel (the loader starts both).
  const catalog = useCatalog({ stores: [id] });
  const { data: row, isLoading, isError, refetch } = useLiveStore(id);
  if (isLoading || (row && catalog.isLoading)) return <StorePending />;
  if (isError && !row) {
    return (
      <SiteLayout>
        <div className="container-page py-8">
          <BackButton className="mb-3" />
          <ErrorState
            title="Couldn't load this store"
            description="Check your connection and try again."
            onRetry={() => void refetch()}
          />
        </div>
      </SiteLayout>
    );
  }
  if (!row) {
    return (
      <SiteLayout>
        <div className="container-page py-8">
          <BackButton className="mb-3" />
          <EmptyState
            title="Store unavailable"
            description="This store isn't open on CampusCart right now."
          />
        </div>
      </SiteLayout>
    );
  }
  const store: Store = {
    id: row.id,
    slug: row.id,
    name: row.name,
    categorySlug: row.category,
    categoryName: storeCategoryLabel(row),
    description: row.description,
    rating: 0,
    reviewCount: 0,
    productCount: catalog.total,
    status: "open",
    location: "On campus",
    responseTime: "Usually within a day",
    joinedAt: new Date(row.created_at).toLocaleDateString("en-GB", {
      month: "short",
      year: "numeric",
    }),
    verified: true,
    featured: false,
    accentFrom: "from-primary-soft",
    accentTo: "to-accent-soft",
    initials: row.name.slice(0, 2).toUpperCase(),
    logoUrl: row.logo_path,
  };
  return (
    <StoreView
      store={store}
      products={catalog.products}
      live
      contactLinks={row.contact_links ?? null}
      whatsapp={row.whatsapp ?? null}
      deliveryTime={row.delivery_time ?? null}
      onRetryProducts={catalog.isError && catalog.products.length === 0 ? catalog.retry : undefined}
      more={
        <LoadMoreButton
          shown={catalog.products.length}
          total={catalog.total}
          hasMore={catalog.hasMore}
          loading={catalog.loadingMore}
          onLoadMore={catalog.loadMore}
        />
      }
    />
  );
}

/** Visitors can report a store; its own seller can't (the follow status already says so). */
function ReportStore({ storeId }: { storeId: string }) {
  const { data } = useStoreFollow(storeId);
  if (data?.can_follow === false) return null;
  return (
    <div className="mt-4 flex justify-end">
      <ComplaintButton targetType="store" targetId={storeId} />
    </div>
  );
}

/** Message Seller and the contact details the seller published (not on their own store). */
function LiveStoreContact({
  store,
  links,
  whatsapp,
}: {
  store: Store;
  links: StoreContactLinks | null;
  whatsapp: string | null;
}) {
  const { data } = useStoreFollow(store.id);
  return (
    <StoreContact
      storeId={store.id}
      storeName={store.name}
      links={links}
      whatsapp={whatsapp}
      ownStore={data?.can_follow === false}
    />
  );
}

/** The store's logo, or its initials when it has none (never a cover image). */
function StoreLogo({ store }: { store: Store }) {
  const img = useImageFallback(store.logoUrl ? (thumbUrl(store.logoUrl, 224) ?? null) : null);
  return (
    <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-3xl border border-border bg-surface text-2xl font-semibold text-primary shadow-sm sm:size-24">
      {img.showImage && store.logoUrl ? (
        <img
          src={thumbUrl(store.logoUrl, 224) ?? store.logoUrl}
          alt={`${store.name} logo`}
          width={96}
          height={96}
          className="size-full object-cover"
          onError={img.onError}
        />
      ) : (
        store.initials
      )}
    </div>
  );
}

function StoreView({
  store,
  products,
  live,
  more,
  onRetryProducts,
  contactLinks = null,
  whatsapp = null,
  deliveryTime = null,
}: {
  deliveryTime?: DeliveryTimeSettings | null;
  contactLinks?: StoreContactLinks | null;
  whatsapp?: string | null;
  store: Store;
  products: Product[];
  /** a real seller store (sample-catalogue stores can't be followed) */
  live: boolean;
  /** Shown under the listings ("Load more"). */
  more?: ReactNode;
  /** Set when the listings failed to load. */
  onRetryProducts?: (() => void) | undefined;
}) {
  const info = [
    { icon: MapPin, label: "Location", value: store.location },
    { icon: Clock, label: "Response", value: store.responseTime },
    { icon: CalendarDays, label: "On CampusCart since", value: store.joinedAt },
    { icon: Package, label: "Listings", value: `${store.productCount} products` },
  ];

  return (
    <SiteLayout>
      <div className="container-page py-8">
        <BackButton className="mb-3" />
        <PageBreadcrumb
          items={[
            { label: "Home", to: "/" },
            { label: "Stores", to: "/stores" },
            { label: store.name },
          ]}
        />

        <section className="card-surface overflow-hidden">
          <div className="px-5 py-6 sm:px-8">
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4">
              <StoreLogo store={store} />
              <div className="min-w-0">
                <h1 className="flex items-center gap-2 text-xl font-semibold sm:text-3xl">
                  <span className="truncate">{store.name}</span>
                  {store.verified && (
                    <BadgeCheck
                      className="size-5 shrink-0 text-accent"
                      aria-label="Verified store"
                    />
                  )}
                </h1>
                <p className="text-sm text-muted-foreground">{store.categoryName}</p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Rating value={store.rating} reviewCount={store.reviewCount} size="md" />
              <StatusBadge status={store.status} />
              <Badge variant="secondary">{store.productCount} products</Badge>
            </div>

            <p className="mt-4 max-w-3xl text-sm text-muted-foreground">{store.description}</p>
            <DeliveryEstimate className="mt-4 max-w-xl" settings={deliveryTime} />

            <div className="mt-5 flex flex-wrap gap-3">
              {live && <FollowButton storeId={store.id} />}
            </div>
            {live && <LiveStoreContact store={store} links={contactLinks} whatsapp={whatsapp} />}
            {live && <ReportStore storeId={store.id} />}
          </div>
        </section>

        <section className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {info.map((item) => (
            <div key={item.label} className="card-surface flex items-start gap-3 p-4">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
                <item.icon className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">{item.label}</p>
                <p className="truncate text-sm font-semibold">{item.value}</p>
              </div>
            </div>
          ))}
        </section>

        <section className="mt-10">
          <h2 className="text-xl font-semibold sm:text-2xl">Products from {store.name}</h2>
          <div className="mt-5">
            {onRetryProducts ? (
              <ErrorState
                title="Couldn't load this store's listings"
                description="Check your connection and try again."
                onRetry={onRetryProducts}
              />
            ) : products.length === 0 ? (
              <EmptyState
                title="No products listed yet"
                description="This store hasn't published any listings."
              />
            ) : (
              <>
                <ProductGrid products={products} />
                {more}
              </>
            )}
          </div>
        </section>
      </div>
    </SiteLayout>
  );
}
