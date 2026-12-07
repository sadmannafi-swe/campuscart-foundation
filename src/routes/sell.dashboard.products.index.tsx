import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Lock, Megaphone, MoreVertical, Package, Plus, Star } from "lucide-react";
import { toast } from "sonner";
import { SellerShell } from "@/components/seller/SellerShell";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { apiDelete, apiPatch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useFeatureProduct, useSellerFeaturing, dhakaDateTime } from "@/lib/payments";
import { formatPrice } from "@/lib/format";
import {
  useSellerAccount,
  useSellerProducts,
  useSignedUrl,
  type SellerProduct,
} from "@/lib/seller";
import { cn } from "@/lib/utils";
import { useImageFallback } from "@/lib/useImageFallback";

export const Route = createFileRoute("/sell/dashboard/products/")({
  component: SellerProducts,
});

type Filter = "all" | "active" | "inactive";

function SellerProducts() {
  const { store } = useSellerAccount();
  const { data: products = [], isLoading } = useSellerProducts(store?.id);
  const [filter, setFilter] = useState<Filter>("all");
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { data: featuring } = useSellerFeaturing(user?.id);
  const promo = featuring?.promotion ?? null;
  const featureMut = useFeatureProduct(user?.id);
  const featuredIds = new Set(promo?.product_ids ?? []);
  const full = !!promo && featuredIds.size >= promo.max_products;
  const toggleFeature = (p: SellerProduct) => {
    const on = !featuredIds.has(p.id);
    featureMut.mutate(
      { productId: p.id, featured: on },
      {
        onSuccess: () => toast.success(on ? `“${p.name}” is featured` : "Removed from featured"),
        onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update."),
      },
    );
  };

  const active = products.filter((p) => p.is_active);
  const inactive = products.filter((p) => !p.is_active);
  const shown = filter === "all" ? products : filter === "active" ? active : inactive;

  async function toggleActive(product: SellerProduct) {
    const error = await apiPatch(`/seller/products/${product.id}`, {
      is_active: !product.is_active,
    }).then(
      () => null,
      (e: Error) => e,
    );
    if (error) toast.error(error.message);
    else {
      toast.success(product.is_active ? "Product deactivated" : "Product activated");
      void queryClient.invalidateQueries({ queryKey: ["seller-products", store?.id] });
    }
  }

  async function remove(product: SellerProduct) {
    if (!window.confirm(`Delete "${product.name}"? This cannot be undone.`)) return;
    const error = await apiDelete(`/seller/products/${product.id}`).then(
      () => null,
      (e: Error) => e,
    );
    if (error) toast.error(error.message);
    else {
      toast.success("Product deleted");
      void queryClient.invalidateQueries({ queryKey: ["seller-products", store?.id] });
    }
  }

  const tabs: Array<{ id: Filter; label: string }> = [
    { id: "all", label: `All (${products.length})` },
    { id: "active", label: `Active (${active.length})` },
    { id: "inactive", label: `Inactive (${inactive.length})` },
  ];

  return (
    <SellerShell title="Products">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">My Products</h2>
        <Button asChild size="sm">
          <Link to="/sell/dashboard/products/new">
            <Plus className="mr-1 size-4" aria-hidden="true" />
            Add Product
          </Link>
        </Button>
      </div>

      <FeaturingBanner promo={promo} used={featuredIds.size} loaded={!!featuring} />

      <div className="mt-4 flex gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setFilter(t.id)}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-semibold transition-colors",
              filter === t.id
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-4 space-y-3">
        {isLoading && <p className="text-sm text-muted-foreground">Loading products…</p>}
        {!isLoading && shown.length === 0 && (
          <div className="card-surface flex flex-col items-center gap-2 px-6 py-12 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-primary-soft text-primary">
              <Package className="size-6" aria-hidden="true" />
            </span>
            <p className="text-sm font-semibold">No products yet</p>
            <p className="text-xs text-muted-foreground">
              Add your first product to start selling on CampusCart.
            </p>
          </div>
        )}
        {shown.map((product, i) => (
          <ProductRow
            key={product.id}
            index={i}
            product={product}
            featured={featuredIds.has(product.id)}
            canFeature={
              !!promo &&
              // A product CampusCart hid can only be unfeatured, to free its slot.
              (product.moderation === "hidden"
                ? featuredIds.has(product.id)
                : product.is_active && (featuredIds.has(product.id) || !full))
            }
            hasPromotion={!!promo}
            featureBusy={featureMut.isPending}
            onFeature={() => toggleFeature(product)}
            onToggle={() => toggleActive(product)}
            onDelete={() => remove(product)}
          />
        ))}
      </div>
      {products.length > 3 && (
        <Link
          to="/sell/dashboard/products/new"
          className="fab-in fixed bottom-[5.25rem] right-4 z-30 flex items-center gap-1.5 rounded-full bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground shadow-[0_12px_24px_-10px_var(--primary)] lg:hidden"
        >
          <Plus className="size-4" aria-hidden="true" /> Add product
        </Link>
      )}
    </SellerShell>
  );
}

function ProductRow({
  product,
  index,
  featured,
  canFeature,
  hasPromotion,
  featureBusy,
  onFeature,
  onToggle,
  onDelete,
}: {
  product: SellerProduct;
  featured: boolean;
  canFeature: boolean;
  hasPromotion: boolean;
  featureBusy: boolean;
  onFeature: () => void;
  index: number;
  onToggle: () => void;
  onDelete: () => void;
}) {
  const images = (product.images as string[] | null) ?? [];
  const { data: url } = useSignedUrl(images[0] ?? null);
  const img = useImageFallback(url);
  const variants = product.variants ?? [];
  const minPrice = variants.length
    ? Math.min(...variants.map((v) => v.price ?? Number(product.price)))
    : Number(product.price);
  const totalStock = variants.reduce((n, v) => n + v.stock, 0);
  const hidden = product.moderation === "hidden";
  return (
    <div
      className="card-surface an-rise flex items-center gap-3 p-3 transition-shadow hover:shadow-[var(--shadow-card-hover)]"
      style={{ animationDelay: `${Math.min(index, 10) * 45}ms` }}
    >
      <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted">
        {img.showImage && url ? (
          <img src={url} alt="" className="size-full object-cover" onError={img.onError} />
        ) : (
          <Package className="size-5 text-muted-foreground" aria-hidden="true" />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{product.name}</p>
        <p className="text-sm font-semibold text-primary">
          {variants.length > 0 && minPrice !== Number(product.price) ? "From " : ""}
          {formatPrice(variants.length ? minPrice : Number(product.price))}
          {product.original_price != null && (
            <span className="ml-1.5 text-xs font-normal text-muted-foreground line-through">
              {formatPrice(Number(product.original_price))}
            </span>
          )}
        </p>
        <p className="truncate text-[11px] text-muted-foreground">
          {variants.length > 0
            ? `${variants.length} variant${variants.length === 1 ? "" : "s"} · ${totalStock} in stock`
            : product.in_stock
              ? "In stock"
              : "Out of stock"}
          {product.online_payment ? " · bKash/Nagad" : ""}
        </p>
        {hidden && (
          <p className="mt-0.5 text-[11px] text-destructive">
            Hidden by CampusCart
            {product.moderation_reason ? `: ${product.moderation_reason}` : ""}
          </p>
        )}
      </div>
      <span
        className={cn(
          "rounded-full px-2 py-1 text-[11px] font-semibold",
          product.in_stock && product.is_active && !hidden
            ? "bg-accent-soft text-accent"
            : "bg-destructive/10 text-destructive",
        )}
      >
        {hidden
          ? "Hidden"
          : !product.is_active
            ? "Inactive"
            : !product.in_stock
              ? "Out of Stock"
              : product.original_price != null
                ? "Offer"
                : "Active"}
      </span>
      <button
        type="button"
        onClick={onFeature}
        disabled={!canFeature || featureBusy}
        aria-pressed={featured}
        aria-label={featured ? `Unfeature ${product.name}` : `Feature ${product.name}`}
        title={
          !hasPromotion
            ? "Featuring needs an approved promotion package"
            : featured
              ? "Featured — tap to remove"
              : canFeature
                ? "Feature this product"
                : hidden
                  ? "Products hidden by CampusCart can't be featured"
                  : "Your package's featured slots are full"
        }
        className={cn(
          "grid size-8 shrink-0 place-items-center rounded-lg transition-[color,background-color,transform] active:scale-90 disabled:cursor-not-allowed",
          featured
            ? "chip-pop bg-warning/15 text-warning"
            : hasPromotion
              ? "text-muted-foreground hover:bg-muted hover:text-warning disabled:opacity-40"
              : "text-muted-foreground/40",
        )}
      >
        {hasPromotion ? (
          <Star className={cn("size-4", featured && "fill-current")} aria-hidden="true" />
        ) : (
          <Lock className="size-3.5" aria-hidden="true" />
        )}
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="Product actions"
          className="grid size-8 place-items-center rounded-lg text-muted-foreground"
        >
          <MoreVertical className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild>
            <Link to="/sell/dashboard/products/$productId" params={{ productId: product.id }}>
              Edit product
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onToggle}>
            {product.is_active ? "Deactivate" : "Activate"}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onDelete} className="text-destructive">
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** Featuring needs an approved promotion; this explains the state and links to buy one. */
function FeaturingBanner({
  promo,
  used,
  loaded,
}: {
  promo: { package_name: string; max_products: number; expires_at: string; live: boolean } | null;
  used: number;
  loaded: boolean;
}) {
  if (!loaded) return null;
  if (!promo)
    return (
      <Link
        to="/sell/dashboard/payments"
        hash="pay-promote"
        className="card-surface group mt-4 flex items-center gap-3 p-3 transition-shadow hover:shadow-[var(--shadow-card-hover)]"
        data-testid="featuring-banner"
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
          <Lock className="size-4" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">Feature your products</span>
          <span className="block text-xs text-muted-foreground">
            Buy a promotion package — after approval your store is featured and you pick the
            products.
          </span>
        </span>
        <span className="shrink-0 text-xs font-semibold text-primary group-hover:underline">
          Promote →
        </span>
      </Link>
    );
  return (
    <div
      className="card-surface mt-4 flex items-center gap-3 border-warning/30 bg-warning/5 p-3"
      data-testid="featuring-banner"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-warning/15 text-warning">
        <Megaphone className="size-4" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">
          {promo.package_name}{" "}
          {promo.live ? "is live · your store is featured" : "is approved · starts soon"}
        </span>
        <span className="block text-xs text-muted-foreground">
          Tap <Star className="inline size-3 fill-warning text-warning" aria-hidden="true" /> to
          feature products · {used} of {promo.max_products} used · ends{" "}
          {dhakaDateTime(promo.expires_at)}
        </span>
      </span>
      <span className="shrink-0 rounded-full bg-warning/15 px-2 py-0.5 text-xs font-bold tabular-nums text-warning">
        {used}/{promo.max_products}
      </span>
    </div>
  );
}
