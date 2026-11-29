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
import { useLiveProducts, useLiveStores } from "@/lib/liveCatalog";
import { cart } from "@/lib/cart";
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

export const Route = createFileRoute("/products/$productSlug")({
  loader: ({ params }) => {
    const product = getProductBySlug(params.productSlug);
    // Seller listings live in the database; render them client-side.
    if (!product) return { live: true as const, slug: params.productSlug };
    const store = getStoreById(product.storeId);
    if (!store) return { live: true as const, slug: params.productSlug };
    return {
      live: false as const,
      product,
      store,
      related: getRelatedProducts(product),
      reviews: getReviewsForProduct(product),
    };
  },
  head: ({ loaderData }) => {
    if (!loaderData || loaderData.live) {
      return {
        meta: [
          { title: "Product Details — CampusCart" },
          {
            name: "description",
            content: "View campus seller products and verified purchase reviews on CampusCart.",
          },
          { property: "og:title", content: "Product Details — CampusCart" },
          {
            property: "og:description",
            content: "View campus seller products and verified purchase reviews on CampusCart.",
          },
          { property: "og:type", content: "website" },
          { name: "twitter:card", content: "summary" },
          { name: "robots", content: "noindex" },
        ],
      };
    }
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

function LiveProductDetails({ slug }: { slug: string }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [openingChat, setOpeningChat] = useState(false);
  const { data: live, isLoading } = useLiveProducts();
  const marketplace = useMarketplace();
  const product = live?.find((p) => p.slug === slug);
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
            <div
              style={{ viewTransitionName: "product-hero" }}
              className={cn(
                "grid aspect-square w-full place-items-center overflow-hidden rounded-3xl border border-border bg-gradient-to-br",
                product.accentFrom,
                product.accentTo,
              )}
            >
              {img.showImage ? (
                <img
                  src={product.image}
                  alt={product.name}
                  className="size-full object-cover"
                  onError={img.onError}
                />
              ) : (
                <CategoryIcon name={category?.icon ?? "Tag"} className="size-24 text-primary/70" />
              )}
            </div>
            <LiveProductInfo
              product={product}
              categoryName={category?.name}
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
        <Badge variant="secondary" className="capitalize">
          {product.condition.replace("-", " ")}
        </Badge>
        {available ? (
          <span className="text-xs font-semibold text-accent">In stock</span>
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
      <Button
        variant="outline"
        className="mt-3 w-full border-primary/40 text-primary hover:bg-primary-soft"
        disabled={openingChat}
        onClick={onChat}
      >
        <MessageCircle className="size-4" aria-hidden="true" />
        {openingChat ? "Opening chat…" : `Chat with Seller about this product`}
      </Button>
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
              <Badge variant="secondary">{category?.name}</Badge>
              <Badge variant="secondary" className="capitalize">
                {product.condition.replace("-", " ")}
              </Badge>
              {product.inStock ? (
                <span className="text-xs font-semibold text-accent">In stock</span>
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

/**
 * The seller's store on a product page: logo, name, category, listings and rating
 * from the live store list, linking to the store page. Shows the product's store name
 * while the store list loads.
 */
function StoreLink({ storeId, fallbackName }: { storeId: string; fallbackName: string }) {
  const { stores } = useLiveStores();
  const store = stores.find((s) => s.id === storeId);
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
