import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  BadgeCheck,
  Check,
  ChevronRight,
  MessageCircle,
  Minus,
  Plus,
  ShieldCheck,
  Store as StoreIcon,
  Truck,
} from "lucide-react";
import { toast } from "sonner";
import { AddToCartButton } from "@/components/motion/AddToCartButton";
import { SiteLayout } from "@/components/layout/SiteLayout";
import { BackButton } from "@/components/common/BackButton";
import { PageBreadcrumb } from "@/components/common/PageBreadcrumb";
import { Rating } from "@/components/common/Rating";
import { CategoryIcon } from "@/components/common/CategoryIcon";
import { ProductGrid } from "@/components/commerce/ProductGrid";
import { ProductReviews } from "@/components/commerce/ProductReviews";
import { ComplaintButton } from "@/components/complaints/ComplaintButton";
import { ErrorState } from "@/components/common/StateBlocks";
import {
  SizeChartTable,
  VariantPicker,
  useVariantSelection,
} from "@/components/commerce/VariantPicker";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { discountPercent, formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";
import { loadLiveProduct, useLiveProduct, useLiveStore, useStoreCard } from "@/lib/liveCatalog";
import { DeliveryEstimate } from "@/components/commerce/DeliveryEstimate";
import { hierarchyLabel } from "@shared/categoryTree";
import { liveProductHead } from "@/lib/listingSeo";
import { SITE_ORIGIN } from "@/lib/seo";
import { cart } from "@/lib/cart";
import { productWhatsAppMessage, whatsAppLink } from "@shared/sellerPayments";
import { productCategoryLabel } from "@shared/catalog";
import { openProductChat } from "@/lib/chat";
import { useAuth } from "@/lib/auth";
import { useNavigate } from "@tanstack/react-router";
import type { Product, Review, Store } from "@/lib/types";
import {
  categories,
  getProductBySlug,
  getRelatedProducts,
  getReviewsForProduct,
  getStoreById,
} from "@/data/marketplace";
import { useMarketplace } from "@/lib/marketplace";
import { useImageFallback } from "@/lib/useImageFallback";
import { ProductGallery } from "@/components/commerce/ProductGallery";

export const Route = createFileRoute("/products/$productSlug")({
  loader: async ({ params, context }) => {
    const product = getProductBySlug(params.productSlug);
    const store = product && getStoreById(product.storeId);
    if (product && store)
      return {
        live: false as const,
        product,
        store,
        related: getRelatedProducts(product),
        reviews: getReviewsForProduct(product),
      };
    // A seller's listing, from the API. Loading it before the page renders gives the page
    // the listing's own title, description and canonical address. The page reads the
    // same cached query, so it is fetched once.
    const listing = await loadLiveProduct(context.queryClient, params.productSlug);
    return {
      live: true as const,
      slug: params.productSlug,
      head: liveProductHead(listing),
    };
  },
  // While it loads: the page's own loading view at once, gone as soon as the listing is in.
  pendingComponent: ProductPending,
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
  // Seller listings: built by the loader (head() is part of the app's first download).
  head: ({ loaderData }) => {
    if (!loaderData) return { meta: [{ title: "Product Details — CampusCart" }] };
    if (loaderData.live) return loaderData.head;
    const { product } = loaderData;
    return {
      meta: [
        { title: `${product.name} — DIU CampusCart` },
        { name: "description", content: product.description.slice(0, 155) },
        { property: "og:title", content: `${product.name} — DIU CampusCart` },
        { property: "og:description", content: product.description.slice(0, 155) },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
      ],
    };
  },
  component: ProductDetailsPage,
});

function ProductDetailsPage() {
  const data = Route.useLoaderData();
  if (data.live) return <LiveProductDetails slug={data.slug} />;
  return <StaticProductDetails {...data} />;
}

function ProductPending() {
  return (
    <SiteLayout>
      <div className="container-page py-8">
        <BackButton className="mb-3" />
        <p className="text-sm text-muted-foreground">Loading…</p>
      </div>
    </SiteLayout>
  );
}

function LiveProductDetails({ slug }: { slug: string }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [openingChat, setOpeningChat] = useState(false);
  // Just this listing (GET /api/products/by-slug/:slug), not the whole catalogue.
  const { product, isLoading, isError, retry } = useLiveProduct(slug);
  const marketplace = useMarketplace();
  const category = categories.find((c) => c.slug === product?.categorySlug);
  const img = useImageFallback(product?.image);

  const chatWithSeller = async () => {
    if (!product) return;
    if (!user) {
      toast.error("Log in to chat with the seller");
      void navigate({ to: "/auth", search: { mode: "login" } });
      return;
    }
    setOpeningChat(true);
    try {
      const conversationId = await openProductChat(product.id, marketplace);
      void navigate({ to: "/chat/$conversationId", params: { conversationId } });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not open chat");
    } finally {
      setOpeningChat(false);
    }
  };
  return (
    <SiteLayout>
      <div className="container-page py-8">
        <BackButton className="mb-3" />
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : isError && !product ? (
          <ErrorState
            title="Couldn't load this listing"
            description="Check your connection and try again."
            onRetry={retry}
          />
        ) : !product ? (
          <div className="py-16 text-center">
            <h1 className="text-xl font-semibold">Product unavailable</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              This listing may have been removed.
            </p>
            <Button asChild className="mt-4">
              <Link to="/products" search={{}}>
                Browse products
              </Link>
            </Button>
          </div>
        ) : (
          <div className="grid gap-8 lg:grid-cols-2">
            <ProductGallery
              key={product.id}
              images={product.images ?? (product.imagePath ? [product.imagePath] : [])}
              name={product.name}
              className={cn(product.accentFrom, product.accentTo)}
              fallback={
                <CategoryIcon name={category?.icon ?? "Tag"} className="size-24 text-primary/70" />
              }
            />
            <LiveProductInfo
              product={product}
              categoryName={productCategoryLabel(product.categorySlug, product.categoryOther)}
              image={img.showImage ? product.image : null}
              openingChat={openingChat}
              onChat={() => void chatWithSeller()}
            />
          </div>
        )}
      </div>
    </SiteLayout>
  );
}

const WA_ICON = (
  <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden="true">
    <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21c5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2Zm0 18.15a8.2 8.2 0 0 1-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.23 8.23 0 1 1 6.98 3.86Zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.12-.17.25-.64.81-.78.97-.14.17-.29.19-.54.06a6.7 6.7 0 0 1-1.98-1.22 7.45 7.45 0 0 1-1.37-1.7c-.14-.25-.02-.38.11-.51.11-.11.25-.29.37-.43.12-.15.17-.25.25-.42.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.41-.42-.56-.42h-.48a.92.92 0 0 0-.66.31c-.23.25-.87.85-.87 2.07 0 1.22.89 2.4 1.01 2.56.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.14-1.18-.06-.1-.22-.16-.47-.28Z" />
  </svg>
);

/**
 * WhatsApp chat with this listing's seller: their saved number (+880…), prefilled with
 * the buyer's name (when signed in), the product name and its link. Without a saved
 * number it stays visible but disabled, saying why.
 */
function WhatsAppButton({ product }: { product: Product }) {
  const { user, profile } = useAuth();
  const digits = product.storeWhatsapp;
  if (!digits)
    return (
      <span
        className="flex flex-col gap-1"
        title="This seller hasn't added a WhatsApp number yet. Use Message to contact them."
      >
        <Button
          type="button"
          variant="outline"
          disabled
          aria-describedby="wa-unavailable"
          className="w-full border-border text-muted-foreground sm:w-auto"
        >
          {WA_ICON}
          WhatsApp
        </Button>
        <span id="wa-unavailable" className="sr-only">
          This seller hasn't added a WhatsApp number yet. Use Message to contact them.
        </span>
      </span>
    );
  const origin = typeof window === "undefined" ? SITE_ORIGIN : window.location.origin;
  const url = `${origin}/products/${product.slug}`;
  const buyerName = profile?.full_name || user?.name || null;
  const href = whatsAppLink(digits, productWhatsAppMessage(product.name, url, buyerName));
  return (
    <Button
      asChild
      variant="outline"
      className="w-full border-[#25D366]/50 text-[#075E54] hover:bg-[#25D366]/10 hover:text-[#075E54] dark:text-[#25D366] dark:hover:text-[#25D366] sm:w-auto"
    >
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat with the seller on WhatsApp"
        data-testid="whatsapp-link"
      >
        {WA_ICON}
        WhatsApp
      </a>
    </Button>
  );
}

/** Right-hand column of a live listing: details, variant choice and the buy buttons. */
function LiveProductInfo({
  product,
  categoryName,
  image,
  openingChat,
  onChat,
}: {
  product: Product;
  categoryName: string | undefined;
  image: string | null | undefined;
  openingChat: boolean;
  onChat: () => void;
}) {
  const navigate = useNavigate();
  const sel = useVariantSelection(product.price, product.variantOptions, product.variantRows);
  // Before a full choice, a product whose variants differ in price shows "From ৳min".
  const shownPrice = !sel.hasVariants
    ? product.price
    : sel.variant
      ? (sel.variant.price ?? product.price)
      : sel.minPrice === sel.maxPrice
        ? sel.minPrice
        : null;
  const available = sel.hasVariants ? sel.anyInStock : product.inStock;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        {categoryName && <Badge variant="secondary">{categoryName}</Badge>}
        {hierarchyLabel(product.categorySlug, product.subcategory, product.itemType) && (
          <Badge variant="secondary">
            {hierarchyLabel(product.categorySlug, product.subcategory, product.itemType)}
          </Badge>
        )}
        <Badge variant="secondary" className="capitalize">
          {product.condition.replace("-", " ")}
        </Badge>
        {available ? (
          <span className="text-xs font-semibold text-[oklch(0.45_0.12_152)] dark:text-accent">
            In stock
          </span>
        ) : (
          <span className="text-xs font-semibold text-destructive">Out of stock</span>
        )}
      </div>
      <h1 className="mt-3 text-2xl font-semibold sm:text-3xl">{product.name}</h1>
      <div className="mt-3 flex flex-wrap items-baseline gap-3">
        <span className="price-lg text-2xl" data-testid="product-price">
          {shownPrice === null ? `From ${formatPrice(sel.minPrice)}` : formatPrice(shownPrice)}
        </span>
        {shownPrice === product.price &&
          discountPercent(product.price, product.originalPrice) !== null &&
          product.originalPrice && (
            <>
              <span className="text-base text-muted-foreground line-through">
                {formatPrice(product.originalPrice)}
              </span>
              <span className="rounded-full bg-destructive px-2.5 py-1 text-xs font-semibold text-destructive-foreground">
                Save {discountPercent(product.price, product.originalPrice)}%
              </span>
            </>
          )}
      </div>
      <StoreLink storeId={product.storeId} fallbackName={product.storeName ?? "Campus seller"} />
      <ProductDelivery storeId={product.storeId} productId={product.id} />
      {product.description && (
        <p className="mt-4 whitespace-pre-line text-sm leading-relaxed">{product.description}</p>
      )}
      {sel.hasVariants && <VariantPicker sel={sel} />}
      <SizeChartTable chart={product.sizeChart} />
      <div className="mt-6 flex gap-3">
        <AddToCartButton
          className="flex-1 sm:flex-none"
          disabled={!available}
          image={image}
          onAdd={() => {
            if (!sel.validate()) return false;
            if (!cart.add(product, 1, sel.chosen ?? undefined)) {
              toast.error("You already have all the available stock in your cart.");
              return false;
            }
            return true;
          }}
        />
        <Button
          variant="secondary"
          className="flex-1 sm:flex-none"
          disabled={!available}
          onClick={() => {
            if (!sel.validate()) return;
            void navigate({
              to: "/checkout",
              search: { buy: product.slug, qty: 1, variant: sel.chosen?.id },
            });
          }}
        >
          Buy Now
        </Button>
      </div>
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <Button
          variant="outline"
          className="w-full border-primary/40 text-primary hover:bg-primary-soft"
          disabled={openingChat}
          onClick={onChat}
        >
          <MessageCircle className="size-4" aria-hidden="true" />
          {openingChat ? (
            "Opening chat…"
          ) : (
            <>
              <span className="sm:hidden">Message seller</span>
              <span className="hidden sm:inline">Chat with Seller about this product</span>
            </>
          )}
        </Button>
        <WhatsAppButton product={product} />
      </div>
      {!product.storeWhatsapp && (
        <p className="mt-1.5 text-right text-[11px] text-muted-foreground">
          WhatsApp isn't available — this seller hasn't added a number yet.
        </p>
      )}
      <div className="mt-4 flex justify-end">
        <ComplaintButton targetType="product" targetId={product.id} />
      </div>
      <ProductReviews productId={product.id} />
    </div>
  );
}

function StaticProductDetails({
  product,
  store,
  related,
  reviews,
}: {
  product: Product;
  store: Store;
  related: Product[];
  reviews: Review[];
}) {
  const [quantity, setQuantity] = useState(1);
  const navigate = useNavigate();
  const [selected, setSelected] = useState<Record<string, string>>(
    Object.fromEntries((product.variants ?? []).map((v) => [v.id, v.options[0] ?? ""])),
  );

  const category = categories.find((c) => c.slug === product.categorySlug);
  const discount = discountPercent(product.price, product.originalPrice);

  return (
    <SiteLayout>
      <div className="container-page py-8">
        <BackButton className="mb-3" />
        <PageBreadcrumb
          items={[
            { label: "Home", to: "/" },
            { label: "Products", to: "/products" },
            { label: product.name },
          ]}
        />

        <div className="grid gap-8 lg:grid-cols-2">
          <div>
            <div
              className={cn(
                "grid aspect-square w-full place-items-center rounded-3xl border border-border bg-gradient-to-br",
                product.accentFrom,
                product.accentTo,
              )}
            >
              <CategoryIcon name={category?.icon ?? "Tag"} className="size-24 text-primary/70" />
            </div>
            <div className="mt-4 grid grid-cols-4 gap-3">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className={cn(
                    "grid aspect-square place-items-center rounded-xl border border-border bg-gradient-to-br",
                    product.accentFrom,
                    product.accentTo,
                  )}
                >
                  <CategoryIcon name={category?.icon ?? "Tag"} className="size-6 text-primary/60" />
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">
                {productCategoryLabel(product.categorySlug, product.categoryOther)}
              </Badge>
              <Badge variant="secondary" className="capitalize">
                {product.condition.replace("-", " ")}
              </Badge>
              {product.inStock ? (
                <span className="text-xs font-semibold text-[oklch(0.45_0.12_152)] dark:text-accent">
                  In stock
                </span>
              ) : (
                <span className="text-xs font-semibold text-destructive">Out of stock</span>
              )}
            </div>

            <h1 className="mt-3 text-2xl font-semibold sm:text-3xl">{product.name}</h1>

            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Rating value={product.rating} reviewCount={product.reviewCount} size="md" />
              <span className="text-sm text-muted-foreground">
                {product.reviewCount} verified reviews
              </span>
            </div>

            <div className="mt-5 flex flex-wrap items-baseline gap-3">
              <span className="price-lg text-3xl text-primary">{formatPrice(product.price)}</span>
              {product.originalPrice && (
                <span className="text-base text-muted-foreground line-through">
                  {formatPrice(product.originalPrice)}
                </span>
              )}
              {discount && (
                <span className="rounded-full bg-destructive px-2.5 py-1 text-xs font-semibold text-destructive-foreground">
                  Save {discount}%
                </span>
              )}
            </div>

            <Link
              to="/stores/$storeSlug"
              params={{ storeSlug: store.slug }}
              className="group card-surface mt-6 flex flex-wrap items-center gap-3 p-4 transition-shadow hover:shadow-[var(--shadow-card-hover)]"
            >
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary-soft text-sm font-semibold text-primary">
                {store.initials}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 truncate text-sm font-semibold">
                  {store.name}
                  {store.verified && (
                    <BadgeCheck className="size-4 text-accent" aria-hidden="true" />
                  )}
                </span>
                <span className="text-xs text-muted-foreground">{store.responseTime}</span>
              </span>
              <Rating value={store.rating} showValue />
              <VisitStoreLabel />
            </Link>

            {product.variants?.map((variant) => (
              <div key={variant.id} className="mt-6">
                <p className="text-sm font-semibold">{variant.label}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {variant.options.map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setSelected((prev) => ({ ...prev, [variant.id]: option }))}
                      className={cn(
                        "cursor-pointer rounded-full border border-border px-4 py-2 text-sm transition-colors hover:border-primary",
                        selected[variant.id] === option &&
                          "border-primary bg-primary-soft font-semibold text-primary",
                      )}
                    >
                      {option}
                    </button>
                  ))}
                </div>
              </div>
            ))}

            <div className="mt-6 flex flex-wrap items-center gap-4">
              <div className="flex items-center rounded-full border border-border">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="grid size-11 cursor-pointer place-items-center rounded-full text-muted-foreground hover:text-primary"
                >
                  <Minus className="size-4" aria-hidden="true" />
                </button>
                <span className="w-10 text-center text-sm font-semibold" aria-live="polite">
                  {quantity}
                </span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={() => setQuantity((q) => Math.min(10, q + 1))}
                  className="grid size-11 cursor-pointer place-items-center rounded-full text-muted-foreground hover:text-primary"
                >
                  <Plus className="size-4" aria-hidden="true" />
                </button>
              </div>
              <span className="text-xs text-muted-foreground">Maximum 10 per order</span>
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              <AddToCartButton
                size="lg"
                className="flex-1 sm:flex-none"
                disabled={!product.inStock}
                image={product.image}
                onAdd={() => cart.add(product, quantity)}
              />
              <Button
                size="lg"
                variant="secondary"
                className="flex-1 sm:flex-none"
                disabled={!product.inStock}
                onClick={() =>
                  void navigate({ to: "/checkout", search: { buy: product.slug, qty: quantity } })
                }
              >
                Buy Now
              </Button>
            </div>

            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {[
                { icon: Truck, text: "Free campus pickup, same day" },
                { icon: ShieldCheck, text: "7-day return window" },
              ].map((item) => (
                <div
                  key={item.text}
                  className="flex items-center gap-2 text-sm text-muted-foreground"
                >
                  <item.icon className="size-4 text-accent" aria-hidden="true" />
                  {item.text}
                </div>
              ))}
            </div>
          </div>
        </div>

        <Tabs defaultValue="description" className="mt-12">
          <TabsList>
            <TabsTrigger value="description">Description</TabsTrigger>
            <TabsTrigger value="highlights">Highlights</TabsTrigger>
            <TabsTrigger value="reviews">Reviews</TabsTrigger>
          </TabsList>
          <TabsContent
            value="description"
            className="card-surface mt-4 p-6 text-sm text-muted-foreground"
          >
            {product.description}
          </TabsContent>
          <TabsContent value="highlights" className="card-surface mt-4 p-6">
            <ul className="grid gap-3 sm:grid-cols-2">
              {product.highlights.map((highlight) => (
                <li key={highlight} className="flex items-center gap-2 text-sm">
                  <Check className="size-4 text-accent" aria-hidden="true" />
                  {highlight}
                </li>
              ))}
            </ul>
          </TabsContent>
          <TabsContent value="reviews" className="card-surface mt-4 p-6">
            <ul className="grid gap-5">
              {reviews.map((review) => (
                <li key={review.id} className="border-b border-border pb-5 last:border-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <span className="text-sm font-semibold">{review.author}</span>
                    <Rating value={review.rating} />
                    {review.verifiedPurchase && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent">
                        <BadgeCheck className="size-3" aria-hidden="true" />
                        Verified Purchase
                      </span>
                    )}
                    <span className="ml-auto text-xs text-muted-foreground">{review.date}</span>
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">{review.body}</p>
                </li>
              ))}
            </ul>
          </TabsContent>
        </Tabs>

        {related.length > 0 && (
          <section className="mt-12">
            <h2 className="text-xl font-semibold sm:text-2xl">You may also like</h2>
            <div className="mt-5">
              <ProductGrid products={related} />
            </div>
          </section>
        )}
      </div>
    </SiteLayout>
  );
}

function VisitStoreLabel() {
  return (
    <span className="flex shrink-0 items-center gap-1 rounded-full bg-primary-soft px-3 py-1.5 text-xs font-semibold text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
      <StoreIcon className="size-3.5" aria-hidden="true" />
      Visit Store
      <ChevronRight className="size-3.5" aria-hidden="true" />
    </span>
  );
}

/** The store's delivery promise for this product (guaranteed days, delay, same-day). */
function ProductDelivery({ storeId, productId }: { storeId: string; productId: string }) {
  const { data } = useLiveStore(storeId);
  if (!data?.delivery_time) return null;
  return (
    <DeliveryEstimate
      className="card-surface mt-3 p-3"
      settings={data.delivery_time}
      productIds={[productId]}
    />
  );
}

/**
 * The seller's store on a product page: logo, name, category, listings and rating
 * from that store's own summary, linking to the store page. Shows the product's store
 * name while the summary loads.
 */
function StoreLink({ storeId, fallbackName }: { storeId: string; fallbackName: string }) {
  const store = useStoreCard(storeId);
  const name = store?.name ?? fallbackName;
  const logo = useImageFallback(store?.logoUrl ?? null);
  return (
    <Link
      to="/stores/$storeSlug"
      params={{ storeSlug: storeId }}
      aria-label={`Visit ${name}`}
      className="group card-surface mt-3 flex items-center gap-3 p-3 transition-shadow hover:shadow-[var(--shadow-card-hover)]"
    >
      {logo.showImage ? (
        <img
          src={store?.logoUrl ?? ""}
          alt=""
          onError={logo.onError}
          className="size-11 shrink-0 rounded-xl object-cover"
        />
      ) : (
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary-soft text-sm font-semibold text-primary">
          {name.slice(0, 2).toUpperCase()}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] text-muted-foreground">Sold by</span>
        <span className="flex items-center gap-1.5 text-sm font-semibold">
          <span className="truncate">{name}</span>
          {store?.verified && (
            <BadgeCheck className="size-4 shrink-0 text-accent" aria-hidden="true" />
          )}
        </span>
        {store && (
          <span className="block truncate text-xs text-muted-foreground">
            {store.categoryName} · {store.productCount} listing
            {store.productCount === 1 ? "" : "s"}
            {store.reviewCount > 0 && ` · ★ ${store.rating.toFixed(1)}`}
          </span>
        )}
      </span>
      <VisitStoreLabel />
    </Link>
  );
}
