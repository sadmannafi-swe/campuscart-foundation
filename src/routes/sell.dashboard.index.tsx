import type { ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  ChevronRight,
  CreditCard,
  Package,
  Plus,
  Receipt,
  Star,
  TrendingUp,
  Truck,
  Users,
} from "lucide-react";
import type { SellerAnalytics } from "@shared/analytics";
import { SellerShell, StoreAvatar } from "@/components/seller/SellerShell";
import { UnpaidFeePopup } from "@/components/seller/UnpaidFeePopup";
import { Delta, TrendChart, taka, useCountUp } from "@/components/analytics/Charts";
import { storeStatusMeta, useSellerAccount, useSellerProducts } from "@/lib/seller";
import { useAuth } from "@/lib/auth";
import { orderStatusMeta, shortOrderId, useSellerOrders } from "@/lib/orders";
import { useSellerPayments } from "@/lib/payments";
import { formatPrice } from "@/lib/format";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/sell/dashboard/")({
  component: DashboardOverview,
});

const MONTH = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const monthName = (ym: string) => MONTH[Number(ym.slice(5, 7)) - 1] ?? ym;
const DAY = 86_400_000;

function greeting() {
  const h = (new Date().getUTCHours() + 6) % 24; // Dhaka
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

function DashboardOverview() {
  const { user, profile } = useAuth();
  const { store } = useSellerAccount();
  const { data: products = [] } = useSellerProducts(store?.id);
  const { data: orders = [] } = useSellerOrders(user?.id);
  const { data: analytics } = useQuery({
    queryKey: ["seller-analytics", "30d"],
    enabled: !!store,
    queryFn: () => api<SellerAnalytics>("/seller/analytics?range=30d"),
  });
  const meta = store ? storeStatusMeta[store.status] : null;
  const first = (profile?.full_name || user?.name || "").split(" ")[0];
  // Confirmed orders are not sold yet: their value is pending money until delivered.
  const confirmed = orders.filter((o) => o.status === "confirmed");
  const pendingMoney = confirmed.reduce((n, o) => n + Number(o.subtotal), 0);
  const recent = orders.slice(0, 4);

  return (
    <SellerShell title="Dashboard">
      {store && <UnpaidFeePopup userId={user?.id} />}
      <div className="flex items-center gap-3">
        <StoreAvatar
          logoPath={store?.logo_path ?? null}
          name={store?.name ?? "CC"}
          className="size-12 rounded-2xl"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-lg font-semibold">
            {store?.name ?? "Your store"}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {greeting()}
            {first ? `, ${first}` : ""} 👋
          </p>
        </div>
        {meta && (
          <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", meta.className)}>
            {meta.label}
          </span>
        )}
      </div>

      {store && !store.delivery && (
        <Link
          to="/sell/dashboard/delivery"
          className="mt-4 flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 p-3 text-xs"
          data-testid="delivery-setup-notice"
        >
          <Truck className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
          <span>
            <span className="block font-semibold">Set your delivery areas and charges</span>
            Until you do, buyers can only choose free pickup from your store.{" "}
            <span className="font-semibold text-primary underline">Open Delivery settings</span>
          </span>
        </Link>
      )}

      {/* Add product — the first thing a seller sees */}
      <Link
        to="/sell/dashboard/products/new"
        className="hero-sheen group relative mt-4 flex items-center justify-between gap-3 overflow-hidden rounded-[1.25rem] bg-gradient-to-br from-primary to-[oklch(0.38_0.09_265)] p-5 text-primary-foreground shadow-[var(--shadow-card)] transition-transform active:scale-[0.99]"
      >
        <span>
          <span className="block text-xs font-semibold opacity-80">Ready to sell more?</span>
          <span className="block font-display text-xl font-semibold">Add a new product</span>
          <span className="block text-xs opacity-80">
            Takes about a minute · {products.length} listed
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-primary-foreground px-4 py-2.5 text-sm font-semibold text-primary transition-transform group-hover:scale-105">
          <Plus className="size-4 transition-transform group-hover:rotate-90" aria-hidden="true" />
          Add product
        </span>
      </Link>

      <div className="mt-3">
        <FeeCard />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat
          icon={<TrendingUp className="size-4" />}
          label="Sold · 30 days (delivered)"
          value={analytics?.kpis.sales.value ?? 0}
          format={taka}
          badge={analytics ? <Delta k={analytics.kpis.sales} /> : null}
          index={0}
        />
        <Stat
          icon={<Receipt className="size-4" />}
          label="Pending money (confirmed)"
          value={pendingMoney}
          format={taka}
          badge={
            confirmed.length > 0 ? (
              <span className="rounded-full bg-warning/15 px-1.5 py-0.5 text-[11px] font-bold text-warning">
                {confirmed.length} to deliver
              </span>
            ) : null
          }
          index={1}
        />
        <Stat
          icon={<Users className="size-4" />}
          label="Followers"
          value={analytics?.kpis.followers_total ?? 0}
          badge={
            analytics && analytics.kpis.new_followers.value > 0 ? (
              <span className="rounded-full bg-accent/12 px-1.5 py-0.5 text-[11px] font-bold text-accent">
                +{analytics.kpis.new_followers.value}
              </span>
            ) : null
          }
          index={2}
        />
        <Stat
          icon={<Star className="size-4" />}
          label="Rating"
          value={analytics?.kpis.rating ?? 0}
          format={(n) => (analytics?.kpis.review_count ? n.toFixed(1) : "–")}
          badge={
            analytics?.kpis.review_count ? (
              <span className="text-[11px] font-semibold text-muted-foreground">
                {analytics.kpis.review_count} reviews
              </span>
            ) : null
          }
          index={3}
        />
      </div>

      <Link
        to="/sell/dashboard/analytics"
        className="card-surface group mt-3 block p-4 transition-shadow hover:shadow-[var(--shadow-card-hover)]"
      >
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-sm font-semibold">
            <BarChart3 className="size-4 text-primary" aria-hidden="true" />
            Sales · last 30 days
          </span>
          <span className="flex items-center gap-0.5 text-xs font-semibold text-primary">
            Full analytics
            <ChevronRight
              className="size-4 transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </span>
        </div>
        <div className="mt-2">
          {analytics ? (
            <TrendChart data={analytics.sales_series} format={taka} height={150} name="Sales" />
          ) : (
            <div className="h-[172px] animate-pulse rounded-xl bg-muted/60" />
          )}
        </div>
      </Link>

      <div className="mt-5">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Recent orders</h2>
          <Link to="/sell/dashboard/orders" className="text-xs font-semibold text-primary">
            View all
          </Link>
        </div>
        {recent.length === 0 ? (
          <div className="card-surface px-4 py-10 text-center text-sm text-muted-foreground">
            <Package className="mx-auto mb-2 size-8 text-primary/40" aria-hidden="true" />
            No orders yet. They'll appear here, with a little celebration, once students start
            buying.
          </div>
        ) : (
          <ul className="card-surface divide-y divide-border px-4">
            {recent.map((order) => (
              <li key={order.id}>
                <Link
                  to="/sell/dashboard/orders"
                  search={{ order: order.id }}
                  className="flex items-center gap-3 py-3"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
                    <Receipt className="size-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">
                      {shortOrderId(order.id)} · {order.customer_name}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {order.order_items
                        .map(
                          (i) =>
                            `${i.product_name}${i.variant_label ? ` (${i.variant_label})` : ""} × ${i.quantity}`,
                        )
                        .join(", ")}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-sm font-semibold tabular-nums">
                      {formatPrice(Number(order.subtotal))}
                    </span>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                        orderStatusMeta[order.status].className,
                      )}
                    >
                      {orderStatusMeta[order.status].label}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </SellerShell>
  );
}

function Stat({
  icon,
  label,
  value,
  format = (n) => Math.round(n).toLocaleString("en-US"),
  badge,
  index,
}: {
  icon: ReactNode;
  label: string;
  value: number;
  format?: (n: number) => string;
  badge?: ReactNode;
  index: number;
}) {
  const v = useCountUp(value);
  return (
    <div className="card-surface an-rise p-3.5" style={{ animationDelay: `${index * 60}ms` }}>
      <div className="flex items-center justify-between gap-2">
        <span className="grid size-8 place-items-center rounded-xl bg-primary-soft text-primary">
          {icon}
        </span>
        {badge}
      </div>
      <p className="mt-2.5 font-display text-xl font-semibold tabular-nums">{format(v)}</p>
      <p className="text-[11px] text-muted-foreground">{label}</p>
    </div>
  );
}

/** The platform fee: what's due (with a countdown), or this month's running estimate. */
function FeeCard() {
  const { user } = useAuth();
  const { data } = useSellerPayments(user?.id);
  if (!data) return <div className="card-surface h-[132px] animate-pulse" />;
  const due = data.invoices
    .filter((i) => ["pending", "rejected", "overdue"].includes(i.display_status))
    .sort((a, b) => a.due_at.localeCompare(b.due_at))[0];
  const submitted = data.invoices.find((i) => i.display_status === "submitted");
  const cm = data.current_month;

  if (due) {
    const total = new Date(due.due_at).getTime() - new Date(due.period_end).getTime();
    const left = new Date(due.due_at).getTime() - Date.now();
    const daysLeft = Math.max(0, Math.ceil(left / DAY));
    const progress = Math.min(100, Math.max(4, 100 - (left / (total || 1)) * 100));
    const overdue = due.display_status === "overdue" || left < 0;
    return (
      <Link
        to="/sell/dashboard/payments"
        className="card-surface group block p-4"
        data-testid="fee-card"
      >
        <div className="flex items-start gap-3">
          <span
            className={cn(
              "grid size-10 shrink-0 place-items-center rounded-xl",
              overdue ? "bg-destructive/10 text-destructive" : "bg-warning/15 text-warning",
            )}
          >
            <CreditCard className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
              Platform fee · {monthName(due.billing_month)}
            </p>
            <p className="font-display text-xl font-semibold tabular-nums">
              {formatPrice(due.fee)}
              <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                {due.commission_percent}% of {formatPrice(due.eligible_sales)} sales
              </span>
            </p>
            <p
              className={cn("text-xs font-semibold", overdue ? "text-destructive" : "text-warning")}
            >
              {overdue
                ? "Overdue — pay now to keep your store published"
                : `Due ${new Date(due.due_at).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "short",
                    timeZone: "Asia/Dhaka",
                  })} · ${daysLeft} day${daysLeft === 1 ? "" : "s"} left`}
            </p>
          </div>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className={cn(
              "fee-fill h-full rounded-full",
              overdue ? "bg-destructive" : "bg-warning",
            )}
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="mt-3 flex items-center justify-between">
          <span className="text-xs text-muted-foreground">bKash · Nagad accepted</span>
          <span className="flex items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-transform group-hover:scale-105">
            Pay now <ChevronRight className="size-3.5" aria-hidden="true" />
          </span>
        </div>
      </Link>
    );
  }
  return (
    <Link
      to="/sell/dashboard/payments"
      className="card-surface group flex items-center gap-3 p-4"
      data-testid="fee-card"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent/12 text-accent">
        <CreditCard className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
          Platform fee · {monthName(cm.month)} so far
        </span>
        <span className="block font-display text-lg font-semibold tabular-nums">
          {cm.billable ? formatPrice(cm.estimated_fee) : "Free this month"}
          {cm.billable && (
            <span className="ml-1.5 text-xs font-normal text-muted-foreground">
              5% of {formatPrice(cm.sales)} delivered sales
            </span>
          )}
        </span>
        <span className="block text-xs font-semibold text-accent">
          {submitted ? "Payment submitted · awaiting verification" : "Nothing due right now ✓"}
        </span>
      </span>
      <ChevronRight
        className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5"
        aria-hidden="true"
      />
    </Link>
  );
}
