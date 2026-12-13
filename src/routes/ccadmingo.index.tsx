import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, EyeOff, Loader2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type {
  AdminApplication,
  AdminOrder,
  ComplaintStatus,
  StoreOrderSummary,
} from "@shared/types";
import { api, apiPost } from "@/lib/api";
import { storeStatusMeta, useUniversities, type StoreStatus } from "@/lib/seller";
import { cn } from "@/lib/utils";
import { CampusModeration } from "@/components/admin/CampusModeration";
import { EventManager } from "@/components/admin/EventManager";
import { PopularSearchesManager } from "@/components/admin/PopularSearchesManager";
import { AdminGate } from "@/components/admin/AdminGate";
import { ConsoleAccount } from "@/components/admin/ConsoleAccount";
import { useStaffRole } from "@/lib/roles";
import { RefundButton } from "@/components/admin/RefundButton";
import { formatPrice } from "@/lib/format";
import { orderStatusMeta, shortOrderId } from "@/lib/orders";
import { useImageFallback } from "@/lib/useImageFallback";
import { storeCategoryLabel } from "@shared/universities";

interface FeaturableProduct {
  id: string;
  name: string;
  price: number;
  store_id: string;
  university_slug: string;
  featured_university_slug: string | null;
}

export const Route = createFileRoute("/ccadmingo/")({
  head: () => ({
    meta: [
      { title: "CampusCart Admin Console" },
      {
        name: "description",
        content: "CampusCart administrator console.",
      },
      { property: "og:title", content: "CampusCart Admin Console" },
      {
        property: "og:description",
        content: "CampusCart administrator console.",
      },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AdminPage,
});

const tabs: Array<{ id: StoreStatus; label: string }> = [
  { id: "pending", label: "Pending" },
  { id: "approved", label: "Approved" },
  { id: "rejected", label: "Rejected" },
  { id: "suspended", label: "Unpublished" },
];

function AdminPage() {
  return (
    <AdminGate>
      <AdminConsole />
    </AdminGate>
  );
}

function AdminConsole() {
  const role = useStaffRole();
  const [tab, setTab] = useState<StoreStatus>("pending");
  const queryClient = useQueryClient();
  const { data: universities = [] } = useUniversities();
  const { data: featProducts = [] } = useQuery({
    queryKey: ["cc-admin-feat-products"],
    queryFn: () => api<FeaturableProduct[]>("/admin/featurable-products"),
  });
  const feature = useMutation({
    mutationFn: (data: { kind: "store" | "product"; id: string; universitySlug: string | null }) =>
      apiPost("/admin/feature", data),
    onSuccess: () => {
      toast.success("Featured content updated.");
      void queryClient.invalidateQueries({ queryKey: ["cc-admin-applications"] });
      void queryClient.invalidateQueries({ queryKey: ["cc-admin-feat-products"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update."),
  });
  const { data: orderData } = useQuery({
    queryKey: ["cc-admin-orders"],
    queryFn: () =>
      api<{ orders: AdminOrder[]; summaries: Record<string, StoreOrderSummary> }>("/admin/orders"),
    refetchInterval: 30000,
  });

  const { data: applications = [], isLoading } = useQuery({
    queryKey: ["cc-admin-applications"],
    queryFn: () => api<AdminApplication[]>("/admin/applications"),
  });
  const { data: complaintCounts } = useQuery({
    queryKey: ["admin-complaints-summary"],
    queryFn: () => api<Record<ComplaintStatus, number>>("/admin/complaints/summary"),
    refetchInterval: 60000,
  });
  const complaintsWaiting = complaintCounts ? complaintCounts.open + complaintCounts.in_review : 0;

  const update = useMutation({
    mutationFn: (data: {
      storeId: string;
      sellerId: string;
      status: StoreStatus;
      reason?: string | null;
    }) =>
      apiPost(`/admin/stores/${data.storeId}/status`, {
        status: data.status,
        reason: data.reason ?? null,
      }),
    onSuccess: () => {
      toast.success("Application updated.");
      void queryClient.invalidateQueries({ queryKey: ["cc-admin-applications"] });
      void queryClient.invalidateQueries({ queryKey: ["cc-admin-feat-products"] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Could not update application."),
  });

  const visible = applications.filter((a) => a.store.status === tab);

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto w-full max-w-3xl px-4 py-8">
        <Link
          to="/ccadmingo/analytics"
          className="card-surface mb-3 flex items-center justify-between gap-3 p-4 transition-shadow hover:shadow-[var(--shadow-card-hover)]"
        >
          <span>
            <span className="block text-sm font-semibold">Platform Analytics</span>
            <span className="block text-xs text-muted-foreground">
              GMV, orders, revenue, growth, top stores and categories
            </span>
          </span>
          <span className="text-sm font-medium text-primary">Open →</span>
        </Link>
        {role === "admin" && (
          <Link
            to="/ccadmingo/payments"
            className="card-surface mb-3 flex items-center justify-between gap-3 p-4 transition-shadow hover:shadow-[var(--shadow-card-hover)]"
          >
            <span>
              <span className="block text-sm font-semibold">Payment Management</span>
              <span className="block text-xs text-muted-foreground">
                Platform fees, featured promotions, bKash/Nagad verification
              </span>
            </span>
            <span className="text-sm font-medium text-primary">Open →</span>
          </Link>
        )}
        {role === "admin" && (
          <Link
            to="/ccadmingo/roles"
            className="card-surface mb-3 flex items-center justify-between gap-3 p-4 transition-shadow hover:shadow-[var(--shadow-card-hover)]"
          >
            <span>
              <span className="block text-sm font-semibold">Administrative Roles</span>
              <span className="block text-xs text-muted-foreground">
                Admins, Moderators and Sellers: add, remove and review
              </span>
            </span>
            <span className="text-sm font-medium text-primary">Open →</span>
          </Link>
        )}
        <Link
          to="/ccadmingo/users"
          className="card-surface mb-3 flex items-center justify-between gap-3 p-4 transition-shadow hover:shadow-[var(--shadow-card-hover)]"
        >
          <span>
            <span className="block text-sm font-semibold">Users</span>
            <span className="block text-xs text-muted-foreground">
              {role === "admin"
                ? "Search accounts, ban or lift bans, manage admins"
                : "Search accounts, ban or lift bans"}
            </span>
          </span>
          <span className="text-sm font-medium text-primary">Open →</span>
        </Link>
        <Link
          to="/ccadmingo/products"
          className="card-surface mb-3 flex items-center justify-between gap-3 p-4 transition-shadow hover:shadow-[var(--shadow-card-hover)]"
        >
          <span>
            <span className="block text-sm font-semibold">Products</span>
            <span className="block text-xs text-muted-foreground">
              Find listings, hide ones that break the rules, restore them
            </span>
          </span>
          <span className="text-sm font-medium text-primary">Open →</span>
        </Link>
        <Link
          to="/ccadmingo/complaints"
          className="card-surface mb-6 flex items-center justify-between gap-3 p-4 transition-shadow hover:shadow-[var(--shadow-card-hover)]"
        >
          <span>
            <span className="flex items-center gap-2 text-sm font-semibold">
              Complaints
              {!!complaintsWaiting && (
                <span className="rounded-full bg-destructive px-2 py-0.5 text-[11px] font-semibold text-destructive-foreground">
                  {complaintsWaiting} waiting
                </span>
              )}
            </span>
            <span className="block text-xs text-muted-foreground">
              Buyer complaints about products, stores and orders
            </span>
          </span>
          <span className="text-sm font-medium text-primary">Open →</span>
        </Link>
        <ConsoleAccount />
        <EventManager />
        <PopularSearchesManager />

        <h1 className="text-xl font-semibold">Seller Applications</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Verify student sellers and control which stores are public in each university marketplace.
        </p>

        <div className="mt-5 flex gap-2 overflow-x-auto">
          {tabs.map((t) => {
            const count = applications.filter((a) => a.store.status === t.id).length;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  "shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors",
                  tab === t.id
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground",
                )}
              >
                {t.label} ({count})
              </button>
            );
          })}
        </div>

        {isLoading && (
          <div className="mt-8 grid place-items-center">
            <Loader2 className="size-5 animate-spin text-primary" />
          </div>
        )}

        {!isLoading && visible.length === 0 && (
          <p className="card-surface mt-5 p-8 text-center text-sm text-muted-foreground">
            No {tabs.find((t) => t.id === tab)?.label.toLowerCase()} applications.
          </p>
        )}

        <ul className="mt-5 space-y-3">
          {visible.map(
            ({ store, seller, studentId, hasStudentIdImage, logoUrl, universityName }) => {
              const uni = universities.find((u) => u.slug === store.university_slug);
              const meta = storeStatusMeta[store.status];
              return (
                <li key={store.id} className="card-surface p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <StoreLogo url={logoUrl} name={store.name} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{store.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {universityName ?? uni?.name ?? store.university_slug} ·{" "}
                          {storeCategoryLabel(store)}
                        </p>
                      </div>
                    </div>
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-1 text-xs font-semibold",
                        meta.className,
                      )}
                    >
                      {meta.label}
                    </span>
                  </div>

                  <p className="mt-2 text-sm text-muted-foreground">{store.description}</p>

                  <dl className="mt-3 grid gap-2 rounded-xl bg-muted/60 p-3 text-xs sm:grid-cols-2">
                    <Detail label="Seller" value={seller?.full_name ?? "—"} />
                    <Detail label="Email" value={seller?.email ?? "—"} />
                    <Detail label="Phone" value={seller?.phone ?? "—"} />
                    <Detail label="Store contact" value={store.contact_number} />
                    <Detail
                      label="University"
                      value={universityName ?? uni?.name ?? store.university_slug}
                    />
                    <Detail
                      label="Applied on"
                      value={new Date(store.created_at).toLocaleString("en-GB", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    />
                    {role === "admin" && (
                      <Detail label="Student ID (admin only)" value={studentId ?? "—"} />
                    )}
                    <Detail label="Department" value={seller?.department ?? "—"} />
                    <Detail label="Batch" value={seller?.batch ?? "—"} />
                  </dl>

                  {store.status === "approved" && (
                    <FeatureBlock
                      universities={universities}
                      disabled={feature.isPending}
                      onChange={(kind, id, universitySlug) =>
                        feature.mutate({ kind, id, universitySlug })
                      }
                      store={{
                        id: store.id,
                        name: store.name,
                        home: store.university_slug,
                        featured: store.featured_university_slug,
                      }}
                      products={featProducts.filter((p) => p.store_id === store.id)}
                    />
                  )}

                  <StoreOrders
                    summary={orderData?.summaries[store.id]}
                    orders={orderData?.orders.filter((o) => o.order.store_id === store.id) ?? []}
                  />

                  {store.status === "rejected" && store.rejection_reason && (
                    <p className="mt-2 text-xs text-destructive">
                      Rejection reason: {store.rejection_reason}
                    </p>
                  )}

                  {role === "admin" && (
                    <div className="mt-3">
                      <p className="text-xs text-muted-foreground">Student ID photo (admin only)</p>
                      {hasStudentIdImage ? (
                        <StudentIdPhoto storeId={store.id} />
                      ) : (
                        <p className="text-xs font-semibold">Not submitted</p>
                      )}
                    </div>
                  )}

                  <div className="mt-3 flex flex-wrap gap-2">
                    {store.status !== "approved" && (
                      <Button
                        size="sm"
                        disabled={update.isPending}
                        onClick={() =>
                          update.mutate({
                            storeId: store.id,
                            sellerId: store.seller_id,
                            status: "approved",
                          })
                        }
                      >
                        <CheckCircle2 className="mr-1.5 size-4" aria-hidden="true" />
                        Approve
                      </Button>
                    )}
                    {store.status !== "rejected" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={update.isPending}
                        onClick={() => {
                          const reason = window.prompt(
                            "Reason for rejection (shown to the seller)",
                          );
                          if (reason === null) return;
                          update.mutate({
                            storeId: store.id,
                            sellerId: store.seller_id,
                            status: "rejected",
                            reason: reason.trim() || null,
                          });
                        }}
                      >
                        <XCircle className="mr-1.5 size-4" aria-hidden="true" />
                        Reject
                      </Button>
                    )}
                    {store.status === "approved" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={update.isPending}
                        onClick={() =>
                          update.mutate({
                            storeId: store.id,
                            sellerId: store.seller_id,
                            status: "suspended",
                          })
                        }
                      >
                        <EyeOff className="mr-1.5 size-4" aria-hidden="true" />
                        Unpublish / Suspend
                      </Button>
                    )}
                  </div>
                </li>
              );
            },
          )}
        </ul>

        <CampusModeration />

        <p className="mt-8 text-center text-xs text-muted-foreground">
          <Link to="/" className="hover:text-primary">
            ← Back to CampusCart
          </Link>
        </p>
      </div>
    </div>
  );
}

function StoreLogo({ url, name }: { url: string | null; name: string }) {
  const img = useImageFallback(url);
  return img.showImage && url ? (
    <img
      src={url}
      alt={`${name} logo`}
      onError={img.onError}
      className="size-12 shrink-0 rounded-xl border border-border object-cover"
    />
  ) : (
    <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary-soft text-sm font-semibold text-primary">
      {name.slice(0, 2).toUpperCase()}
    </span>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-semibold text-foreground">{value}</dd>
    </div>
  );
}

function StoreOrders({
  summary,
  orders,
}: {
  summary?: StoreOrderSummary | undefined;
  orders: AdminOrder[];
}) {
  const s = summary ?? {
    total: 0,
    confirmed: 0,
    delivered: 0,
    cancelled: 0,
    deliveredSales: 0,
  };
  const cells: Array<[string, string | number]> = [
    ["Total Orders", s.total],
    ["Confirmed (pending)", s.confirmed],
    ["Delivered (sold)", s.delivered],
    ["Cancelled", s.cancelled],
    ["Delivered Sales", formatPrice(s.deliveredSales)],
  ];
  return (
    <details className="mt-3 rounded-xl border border-border p-3 text-xs">
      <summary className="cursor-pointer font-semibold">
        Orders ({s.total}) · Delivered sales {formatPrice(s.deliveredSales)}
      </summary>
      <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {cells.map(([k, v]) => (
          <Detail key={k} label={k} value={String(v)} />
        ))}
      </dl>
      <p className="mt-1 text-[11px] text-muted-foreground">
        Delivered sales count product amounts only, after recorded refunds.
      </p>
      {orders.length > 0 && (
        <ul className="mt-2 divide-y divide-border">
          {orders.map(({ order, items }) => (
            <li key={order.id} className="py-2">
              <div className="flex justify-between gap-2">
                <span className="font-semibold">
                  {shortOrderId(order.id)} · {order.customer_name} · {order.customer_phone}
                </span>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 font-semibold",
                    orderStatusMeta[order.status].className,
                  )}
                >
                  {orderStatusMeta[order.status].label}
                </span>
              </div>
              <p className="text-muted-foreground">
                {items.map((i) => `${i.product_name} ×${i.quantity}`).join(", ")}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-muted-foreground">
                  {new Date(order.created_at).toLocaleDateString("en-GB")} ·{" "}
                  {order.university_slug.toUpperCase()} · Total{" "}
                  {formatPrice(Number(order.subtotal))}
                  {order.refunded_amount > 0 && (
                    <span className="font-semibold text-foreground">
                      {" "}
                      · Refunded {formatPrice(order.refunded_amount)}
                    </span>
                  )}
                </p>
                {order.status === "delivered" && <RefundButton orderId={order.id} />}
              </div>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

type FeatUni = { slug: string; short_name: string };
type FeatItem = { id: string; name: string; home: string; featured: string | null };

function FeatureRow({
  kind,
  item,
  universities,
  disabled,
  onChange,
}: {
  kind: "store" | "product";
  item: FeatItem;
  universities: FeatUni[];
  disabled: boolean;
  onChange: (kind: "store" | "product", id: string, slug: string | null) => void;
}) {
  const [target, setTarget] = useState(item.featured ?? item.home);
  return (
    <div className="flex flex-wrap items-center gap-2 py-1.5">
      <span className="min-w-0 flex-1 truncate font-semibold">
        {kind === "store" ? "Store: " : ""}
        {item.name}
        {item.featured && (
          <span className="ml-1.5 rounded-full bg-accent-soft px-2 py-0.5 text-accent">
            Featured · {item.featured.toUpperCase()}
          </span>
        )}
      </span>
      <select
        value={target}
        onChange={(e) => setTarget(e.target.value)}
        className="h-8 rounded-lg border border-border bg-background px-2"
        aria-label="Target marketplace"
      >
        {universities.map((u) => (
          <option key={u.slug} value={u.slug}>
            {u.short_name}
          </option>
        ))}
      </select>
      <Button
        size="sm"
        variant="outline"
        disabled={disabled}
        onClick={() => onChange(kind, item.id, target)}
      >
        {item.featured ? "Update" : "Feature"}
      </Button>
      {item.featured && (
        <Button
          size="sm"
          variant="ghost"
          disabled={disabled}
          onClick={() => onChange(kind, item.id, null)}
        >
          Unfeature
        </Button>
      )}
    </div>
  );
}

function FeatureBlock({
  store,
  products,
  universities,
  disabled,
  onChange,
}: {
  store: FeatItem;
  products: Array<{
    id: string;
    name: string;
    university_slug: string;
    featured_university_slug: string | null;
  }>;
  universities: FeatUni[];
  disabled: boolean;
  onChange: (kind: "store" | "product", id: string, slug: string | null) => void;
}) {
  return (
    <details className="mt-3 rounded-xl border border-border p-3 text-xs">
      <summary className="cursor-pointer font-semibold">Featured content</summary>
      <FeatureRow
        kind="store"
        item={store}
        universities={universities}
        disabled={disabled}
        onChange={onChange}
      />
      {products.length === 0 ? (
        <p className="py-1 text-muted-foreground">No active products.</p>
      ) : (
        products.map((p) => (
          <FeatureRow
            key={p.id}
            kind="product"
            universities={universities}
            disabled={disabled}
            onChange={onChange}
            item={{
              id: p.id,
              name: p.name,
              home: p.university_slug,
              featured: p.featured_university_slug,
            }}
          />
        ))
      )}
    </details>
  );
}

/** Fetches a signed link only when the admin asks to see the photo (each view is logged). */
function StudentIdPhoto({ storeId }: { storeId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  if (!url) {
    return (
      <Button
        size="sm"
        variant="outline"
        className="mt-1"
        disabled={loading}
        onClick={async () => {
          setLoading(true);
          try {
            const r = await api<{ url: string }>(`/admin/applications/${storeId}/student-id-photo`);
            setUrl(r.url);
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Could not load the photo.");
          } finally {
            setLoading(false);
          }
        }}
      >
        {loading && <Loader2 className="size-4 animate-spin" />} Show student ID photo
      </Button>
    );
  }
  return (
    <a href={url} target="_blank" rel="noreferrer noopener">
      <img
        src={url}
        alt="Student ID"
        className="mt-1 max-h-48 rounded-xl border border-border object-contain"
      />
    </a>
  );
}
