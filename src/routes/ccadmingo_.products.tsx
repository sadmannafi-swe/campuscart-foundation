import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Eye, EyeOff, ExternalLink, Loader2, Package, Search } from "lucide-react";
import { toast } from "sonner";
import type { AdminAuditEntry, AdminProductList, AdminProductRow } from "@shared/types";
import { AdminGate } from "@/components/admin/AdminGate";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, apiPost } from "@/lib/api";
import { formatPrice } from "@/lib/format";
import { liveProductSlug } from "@/lib/liveCatalog";
import { storeStatusMeta } from "@/lib/seller";
import { useImageFallback } from "@/lib/useImageFallback";
import { cn } from "@/lib/utils";
import { productCategoryLabel } from "@shared/catalog";

export const Route = createFileRoute("/ccadmingo_/products")({
  // ?q= pre-fills the search (links from a complaint about a product).
  validateSearch: (s: Record<string, unknown>): { q?: string } =>
    typeof s["q"] === "string" && s["q"] ? { q: s["q"].slice(0, 100) } : {},
  head: () => ({
    meta: [
      { title: "Products — CampusCart Admin" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: () => (
    <AdminGate>
      <AdminProductsPage />
    </AdminGate>
  ),
});

type StatusFilter = "" | "hidden" | "visible";

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

const ACTION_LABELS: Record<string, string> = {
  product_hide: "Hidden",
  product_show: "Restored",
};

function ProductBadges({ p }: { p: AdminProductRow }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {p.moderation === "hidden" && (
        <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-semibold text-destructive">
          Hidden by admin
        </span>
      )}
      {!p.is_active && (
        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
          Turned off by seller
        </span>
      )}
      {!p.in_stock && (
        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
          Out of stock
        </span>
      )}
      {p.store_status !== "approved" && (
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-[11px] font-semibold",
            storeStatusMeta[p.store_status].className,
          )}
        >
          Store {storeStatusMeta[p.store_status].label.toLowerCase()}
        </span>
      )}
    </div>
  );
}

function Thumb({ src }: { src: string | null }) {
  const img = useImageFallback(src);
  return (
    <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted">
      {img.showImage && src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          className="size-full object-cover"
          onError={img.onError}
        />
      ) : (
        <Package className="size-5 text-muted-foreground" aria-hidden="true" />
      )}
    </span>
  );
}

function AdminProductsPage() {
  const { q: initial = "" } = Route.useSearch();
  const [text, setText] = useState(initial);
  const [q, setQ] = useState(initial);
  const [status, setStatus] = useState<StatusFilter>("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<AdminProductRow | null>(null);

  // Search as you type, without a request per keystroke.
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(text.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [text]);

  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (status) params.set("status", status);
  params.set("page", String(page));
  const { data, isLoading, isError, isFetching } = useQuery({
    queryKey: ["admin-products", q, status, page],
    queryFn: () => api<AdminProductList>(`/admin/products?${params.toString()}`),
    placeholderData: (prev) => prev,
  });
  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  const filters: Array<{ value: StatusFilter; label: string }> = [
    { value: "", label: "All" },
    { value: "hidden", label: "Hidden" },
    { value: "visible", label: "Visible" },
  ];

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:py-8">
        <Link
          to="/ccadmingo"
          className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" /> Admin console
        </Link>
        <h1 className="font-display text-2xl font-semibold">Products</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Hide listings that break the rules. A hidden product leaves the marketplace, search, chat
          and checkout; the seller keeps it, sees your reason and is notified. Every change is
          recorded with your name.
        </p>

        <div className="mt-5 space-y-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Search by product name, store name or product id"
              aria-label="Search products"
              className="pl-9"
              maxLength={100}
            />
          </div>
          <div role="group" aria-label="Visibility" className="flex gap-1.5">
            {filters.map((o) => (
              <button
                key={o.value}
                type="button"
                aria-pressed={status === o.value}
                onClick={() => {
                  setStatus(o.value);
                  setPage(1);
                }}
                className={cn(
                  "rounded-full px-3 py-1.5 text-xs font-semibold transition-colors",
                  status === o.value
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground",
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>

        {isLoading && (
          <div className="mt-8 grid place-items-center">
            <Loader2 className="size-5 animate-spin text-primary" aria-label="Loading" />
          </div>
        )}
        {isError && (
          <p className="card-surface mt-5 p-6 text-center text-sm text-destructive">
            Couldn't load products. Please try again.
          </p>
        )}
        {data && (
          <>
            <p className="mt-5 text-xs text-muted-foreground" aria-live="polite">
              {data.total === 0
                ? "No products match."
                : `${data.total.toLocaleString("en-US")} product${data.total === 1 ? "" : "s"}`}
              {isFetching && " · updating…"}
            </p>
            <ul className="mt-2 space-y-2">
              {data.products.map((p) => (
                <li key={p.id} className="card-surface flex items-start gap-3 p-3">
                  <Thumb src={p.image} />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="truncate text-sm font-semibold">{p.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {formatPrice(p.price)} · {p.store_name}
                    </p>
                    <ProductBadges p={p} />
                    {p.moderation === "hidden" && p.moderation_reason && (
                      <p className="line-clamp-2 text-[11px] text-muted-foreground">
                        Reason: {p.moderation_reason}
                      </p>
                    )}
                  </div>
                  <Button size="sm" variant="outline" onClick={() => setOpen(p)}>
                    Manage
                  </Button>
                </li>
              ))}
            </ul>
            {pages > 1 && (
              <nav className="mt-4 flex items-center justify-between" aria-label="Pages">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </Button>
                <span className="text-xs text-muted-foreground">
                  Page {data.page} of {pages}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= pages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </nav>
            )}
          </>
        )}
      </div>
      <ProductDialog product={open} onChange={setOpen} onClose={() => setOpen(null)} />
    </div>
  );
}

function AuditList({ entries }: { entries: AdminAuditEntry[] }) {
  if (entries.length === 0)
    return <p className="text-xs text-muted-foreground">No admin actions on this product yet.</p>;
  return (
    <ol className="space-y-2">
      {entries.map((e) => (
        <li key={e.id} className="rounded-lg bg-muted/60 p-2.5 text-xs">
          <p className="font-semibold">
            {ACTION_LABELS[e.action] ?? e.action}{" "}
            <span className="font-normal text-muted-foreground">
              by {e.actor_name} · {dateTime(e.created_at)}
            </span>
          </p>
          {e.note && <p className="mt-0.5 text-muted-foreground">{e.note}</p>}
        </li>
      ))}
    </ol>
  );
}

function ProductDialog({
  product: p,
  onChange,
  onClose,
}: {
  product: AdminProductRow | null;
  onChange: (p: AdminProductRow) => void;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [hiding, setHiding] = useState(false);
  const [reason, setReason] = useState("");
  const id = p?.id ?? null;

  useEffect(() => {
    setHiding(false);
    setReason("");
  }, [id]);

  const { data: audit, isLoading: auditLoading } = useQuery({
    queryKey: ["admin-product-audit", id],
    queryFn: () => api<AdminAuditEntry[]>(`/admin/products/${id}/audit`),
    enabled: !!id,
  });

  const moderate = useMutation({
    mutationFn: (body: { action: "hide"; reason: string } | { action: "show" }) =>
      apiPost<AdminProductRow>(`/admin/products/${id}/moderation`, body),
    onSuccess: (row, body) => {
      toast.success(
        body.action === "hide"
          ? "Product hidden. The seller has been notified."
          : "Product restored. The seller has been notified.",
      );
      setHiding(false);
      setReason("");
      onChange(row);
      void queryClient.invalidateQueries({ queryKey: ["admin-products"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-product-audit", id] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update."),
  });

  const hidden = p?.moderation === "hidden";
  const viewable = !!p && !hidden && p.is_active && p.store_status === "approved";

  return (
    <Dialog open={!!p} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="break-words pr-6">{p?.name ?? "Product"}</DialogTitle>
          <DialogDescription>
            {p
              ? `${formatPrice(p.price)} · ${p.store_name} · ${productCategoryLabel(p.category, p.category_other)}`
              : ""}
          </DialogDescription>
        </DialogHeader>
        {p && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <Thumb src={p.image} />
              <div className="min-w-0 space-y-1.5">
                <ProductBadges p={p} />
                <p className="text-[11px] text-muted-foreground">Listed {dateTime(p.created_at)}</p>
                {viewable && (
                  <Link
                    to="/products/$productSlug"
                    params={{ productSlug: liveProductSlug(p.name, p.id) }}
                    target="_blank"
                    rel="noopener"
                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                  >
                    View in marketplace <ExternalLink className="size-3" aria-hidden="true" />
                  </Link>
                )}
              </div>
            </div>
            {hidden && p.moderation_reason && (
              <p className="rounded-lg bg-destructive/10 p-3 text-xs text-destructive">
                Hidden{p.moderated_at ? ` on ${dateTime(p.moderated_at)}` : ""}. Reason:{" "}
                {p.moderation_reason}
              </p>
            )}

            {!hiding &&
              (hidden ? (
                <Button
                  size="sm"
                  disabled={moderate.isPending}
                  onClick={() => moderate.mutate({ action: "show" })}
                >
                  {moderate.isPending ? (
                    <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Eye className="mr-1.5 size-4" aria-hidden="true" />
                  )}
                  Restore to marketplace
                </Button>
              ) : (
                <Button size="sm" variant="destructive" onClick={() => setHiding(true)}>
                  <EyeOff className="mr-1.5 size-4" aria-hidden="true" /> Hide product
                </Button>
              ))}

            {hiding && !hidden && (
              <form
                className="space-y-3 rounded-xl border border-destructive/30 p-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  moderate.mutate({ action: "hide", reason: reason.trim() });
                }}
              >
                <p className="text-sm font-semibold">Hide this product</p>
                <p className="text-xs text-muted-foreground">
                  It disappears from the marketplace, search and checkout, and stops being featured.
                  Existing orders aren't changed. The seller sees the reason below.
                </p>
                <div className="space-y-1.5">
                  <Label htmlFor="hide-reason">Reason (shown to the seller)</Label>
                  <Textarea
                    id="hide-reason"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    maxLength={300}
                    rows={3}
                    required
                    minLength={5}
                  />
                </div>
                <div className="flex gap-2">
                  <Button
                    type="submit"
                    size="sm"
                    variant="destructive"
                    disabled={moderate.isPending || reason.trim().length < 5}
                  >
                    {moderate.isPending && (
                      <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden="true" />
                    )}
                    Hide product
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setHiding(false)}>
                    Cancel
                  </Button>
                </div>
              </form>
            )}

            <section aria-labelledby="product-history">
              <h3 id="product-history" className="mb-2 text-sm font-semibold">
                Admin history
              </h3>
              {auditLoading ? (
                <Loader2 className="size-4 animate-spin text-primary" aria-label="Loading" />
              ) : (
                <AuditList entries={audit ?? []} />
              )}
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
