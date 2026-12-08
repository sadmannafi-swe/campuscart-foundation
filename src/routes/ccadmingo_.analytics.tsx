import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  Megaphone,
  CreditCard,
  MessageCircle,
  Receipt,
  ShoppingBag,
  Store,
  TrendingUp,
  UserPlus,
  Users,
} from "lucide-react";
import type { AdminAnalytics, AdminRevenueAnalytics, AnalyticsRange } from "@shared/analytics";
import { AdminGate } from "@/components/admin/AdminGate";
import {
  ColumnChart,
  Donut,
  HBarList,
  HeatmapGrid,
  KpiTile,
  LineMini,
  Panel,
  RangeTabs,
  SeriesTable,
  StackedColumnChart,
  TrendChart,
  CATEGORICAL,
  taka,
  useCountUp,
} from "@/components/analytics/Charts";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";

export const Route = createFileRoute("/ccadmingo_/analytics")({
  head: () => ({
    meta: [
      { title: "Platform Analytics — CampusCart Admin" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: () => (
    <AdminGate>
      <AdminAnalyticsPage />
    </AdminGate>
  ),
});

const int = (n: number) => Math.round(n).toLocaleString("en-US");
const pct = (n: number) => `${n.toFixed(1)}%`;

function AdminAnalyticsPage() {
  const [range, setRange] = useState<AnalyticsRange>("30d");
  const { data, isLoading, isError } = useQuery({
    queryKey: ["admin-analytics", range],
    queryFn: () => api<AdminAnalytics>(`/admin/analytics?range=${range}`),
    placeholderData: (prev) => prev,
  });

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:py-8">
        <Link
          to="/ccadmingo"
          className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" /> Admin console
        </Link>
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-semibold">Platform analytics</h1>
            <p className="text-xs text-muted-foreground">
              All marketplaces · compared with the previous period of the same length.
            </p>
          </div>
          <div className="sm:w-80">
            <RangeTabs value={range} onChange={setRange} />
          </div>
        </div>
        {isError && (
          <p className="card-surface p-6 text-center text-sm">Couldn't load analytics.</p>
        )}
        {isLoading && !data && <div className="card-surface h-72 animate-pulse" />}
        {data && <Body a={data} />}
      </div>
    </div>
  );
}

function Body({ a }: { a: AdminAnalytics }) {
  const k = a.kpis;
  return (
    <div key={a.range} className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <KpiTile
          index={0}
          label="Sold (delivered GMV)"
          kpi={k.gmv}
          format={taka}
          icon={<TrendingUp className="size-4" />}
          spark={a.gmv_series.map((p) => p.value)}
        />
        <KpiTile
          index={1}
          label="Orders"
          kpi={k.orders}
          icon={<Receipt className="size-4" />}
          spark={a.orders_series.map((p) => p.value)}
        />
        <KpiTile
          index={2}
          label="Avg. order value"
          kpi={k.avg_order_value}
          format={taka}
          icon={<ShoppingBag className="size-4" />}
        />
        <KpiTile
          index={3}
          label="Platform revenue (collected)"
          kpi={k.platform_revenue}
          format={taka}
          icon={<CreditCard className="size-4" />}
        />
        <KpiTile
          index={4}
          label="Cancellation rate"
          kpi={k.cancel_rate}
          format={pct}
          icon={<Ban className="size-4" />}
          invert
        />
        <KpiTile
          index={5}
          label="New users"
          kpi={k.new_users}
          icon={<UserPlus className="size-4" />}
          spark={a.users_series.map((p) => p.value)}
        />
        <KpiTile
          index={6}
          label="Buyers who ordered"
          kpi={k.buyers}
          icon={<Users className="size-4" />}
        />
        <KpiTile
          index={7}
          label="New stores"
          kpi={k.new_stores}
          icon={<Store className="size-4" />}
        />
        <KpiTile
          index={8}
          label="Stores with orders"
          kpi={k.active_stores}
          icon={<Store className="size-4" />}
        />
        <KpiTile
          index={9}
          label="New conversations"
          kpi={k.conversations}
          icon={<MessageCircle className="size-4" />}
        />
      </div>

      <div
        className="card-surface an-rise grid grid-cols-2 gap-3 p-4 text-center sm:grid-cols-5"
        style={{ animationDelay: "120ms" }}
      >
        <Total label="Total users" value={int(k.total_users)} />
        <Total label="Approved stores" value={int(k.approved_stores)} />
        <Total label="Stores awaiting review" value={int(k.pending_stores)} />
        <Total label="Live products" value={int(k.live_products)} />
        <Total
          label={`Pending money · ${k.pending_orders} confirmed`}
          value={taka(k.pending_money)}
        />
      </div>

      <Panel title="GMV over time" hint="Delivered orders only, by delivery date." delay={140}>
        <TrendChart data={a.gmv_series} format={taka} name="GMV" />
        <SeriesTable data={a.gmv_series} format={taka} name="GMV" />
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Orders" delay={160}>
          <ColumnChart data={a.orders_series} format={int} name="Orders" />
        </Panel>
        <Panel title="New users" delay={180}>
          <LineMini data={a.users_series} name="New users" />
        </Panel>
      </div>

      <RevenueSection r={a.revenue} />

      <Panel title="New stores" delay={220}>
        <LineMini data={a.stores_series} name="New stores" />
      </Panel>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel
          title="Top stores"
          hint="By delivered sales this period."
          delay={240}
          className="lg:col-span-1"
        >
          <HBarList items={a.top_stores} format={taka} extra={(b) => `${b.extra} orders`} />
        </Panel>
        <Panel title="Top products" delay={260}>
          <HBarList items={a.top_products} format={taka} extra={(b) => `${b.extra} sold`} />
        </Panel>
        <Panel title="Payment methods" delay={280}>
          <Donut items={a.payments} centerLabel="orders" format={(b) => taka(b.extra ?? 0)} />
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Categories" hint="Delivered sales by product category." delay={300}>
          <HBarList items={a.categories} format={taka} extra={(b) => `${b.extra} sold`} />
        </Panel>
        <Panel title="Universities" delay={320}>
          <HBarList items={a.universities} format={taka} extra={(b) => `${b.extra} orders`} />
        </Panel>
        <Panel title="Order status" delay={340}>
          <HBarList items={a.status} format={int} extra={(b) => taka(b.extra ?? 0)} />
        </Panel>
      </div>

      <Panel title="When orders come in" hint="All stores · day of week × time of day." delay={360}>
        <HeatmapGrid data={a.heatmap} />
      </Panel>
    </div>
  );
}

/* ------------------------------------------------------------ revenue streams */

const FEE = CATEGORICAL[0]!;
const PROMO = CATEGORICAL[1]!;

function RevenueSection({ r }: { r: AdminRevenueAnalytics }) {
  const n = r.now;
  const countNote = (c: number, one: string, many = `${one}s`) => `${c} ${c === 1 ? one : many}`;
  return (
    <section className="space-y-4" data-testid="analytics-revenue">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">Platform revenue</h2>
          <p className="text-xs text-muted-foreground">
            Two streams. Collected = paid and approved by an admin. Pending money = paid by the
            store, waiting for approval.
          </p>
        </div>
        <Link
          to="/ccadmingo/payments"
          className="hidden shrink-0 items-center gap-1 text-xs font-semibold text-primary hover:underline sm:inline-flex"
        >
          Payment management <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile
          index={0}
          label="Platform fees collected"
          kpi={r.fees_collected}
          format={taka}
          icon={<CreditCard className="size-4" />}
          spark={r.fee_series.map((p) => p.value)}
        />
        <KpiTile
          index={1}
          label="Promotions collected"
          kpi={r.promotions_collected}
          format={taka}
          icon={<Megaphone className="size-4" />}
          spark={r.promotion_series.map((p) => p.value)}
        />
        <KpiTile
          index={2}
          label="Pending money (all)"
          kpi={{
            value: n.platform_fee.pending + n.promotions.pending,
            previous: n.platform_fee.pending + n.promotions.pending,
          }}
          format={taka}
          icon={<Receipt className="size-4" />}
          badge={
            <span className="rounded-full bg-basha/15 px-1.5 py-0.5 text-[11px] font-bold text-basha">
              {n.platform_fee.pending_count + n.promotions.pending_count} waiting
            </span>
          }
        />
        <KpiTile
          index={3}
          label="Unpaid platform fees"
          kpi={{ value: n.platform_fee.unpaid, previous: n.platform_fee.unpaid }}
          format={taka}
          icon={<Ban className="size-4" />}
          badge={
            <span className="rounded-full bg-destructive/10 px-1.5 py-0.5 text-[11px] font-bold text-destructive">
              {countNote(n.platform_fee.unpaid_count, "bill")}
            </span>
          }
        />
      </div>

      <Panel
        title="Collected over time"
        hint="Platform fees by the day the bill was settled; promotions by the day the payment was approved."
        delay={60}
      >
        <StackedColumnChart
          format={taka}
          series={[
            { name: "Platform fees", data: r.fee_series, color: FEE },
            { name: "Promotions", data: r.promotion_series, color: PROMO },
          ]}
        />
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <StreamCard
          testId="an-rev-fees"
          title="Platform fees"
          hint="5% of each store's delivered sales, billed monthly."
          color={FEE}
          period={r.fees_collected.value}
          periodNote={countNote(r.fees_collected_count.value, "bill")}
          rows={[
            {
              label: "Collected",
              note: countNote(n.platform_fee.collected_count, "bill"),
              value: n.platform_fee.collected,
              tone: "text-accent",
              bar: "bg-accent",
            },
            {
              label: "Pending money",
              note: countNote(n.platform_fee.pending_count, "payment"),
              value: n.platform_fee.pending,
              tone: "text-basha",
              bar: "bg-basha",
            },
            {
              label: "Unpaid",
              note: countNote(n.platform_fee.unpaid_count, "bill"),
              value: n.platform_fee.unpaid,
              tone: "text-destructive",
              bar: "bg-destructive",
            },
          ]}
        />
        <StreamCard
          testId="an-rev-promos"
          title="Store promotions"
          hint={`${countNote(r.live_promotions, "promotion")} live now · ${countNote(r.featured_stores, "store")} featured.`}
          color={PROMO}
          period={r.promotions_collected.value}
          periodNote={countNote(r.promotions_collected_count.value, "payment")}
          rows={[
            {
              label: "Collected",
              note: countNote(n.promotions.collected_count, "payment"),
              value: n.promotions.collected,
              tone: "text-accent",
              bar: "bg-accent",
            },
            {
              label: "Pending money",
              note: countNote(n.promotions.pending_count, "payment"),
              value: n.promotions.pending,
              tone: "text-basha",
              bar: "bg-basha",
            },
          ]}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Promotion packages" hint="Collected this period, by package." delay={120}>
          <HBarList
            items={r.packages}
            format={taka}
            extra={(b) => countNote(b.extra ?? 0, "sale")}
          />
        </Panel>
        <Panel title="Stores owing platform fees" hint="Unpaid bills right now." delay={160}>
          <HBarList
            items={r.top_unpaid}
            format={taka}
            extra={(b) => countNote(b.extra ?? 0, "bill")}
            empty="No unpaid bills."
          />
        </Panel>
      </div>
    </section>
  );
}

function StreamCard({
  title,
  hint,
  color,
  period,
  periodNote,
  rows,
  testId,
}: {
  title: string;
  hint: string;
  color: string;
  period: number;
  periodNote: string;
  testId: string;
  rows: { label: string; note: string; value: number; tone: string; bar: string }[];
}) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  const shown = useCountUp(period);
  return (
    <div className="card-surface an-rise min-w-0 p-4" data-testid={testId}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <i className="inline-block size-2.5 rounded-sm" style={{ background: color }} />
            {title}
          </p>
          <p className="text-[11px] text-muted-foreground">{hint}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="font-display text-lg font-semibold tabular-nums">{taka(shown)}</p>
          <p className="text-[11px] text-muted-foreground">this period · {periodNote}</p>
        </div>
      </div>
      <p className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        All time, right now
      </p>
      <ul className="mt-2 space-y-2.5">
        {rows.map((r) => (
          <li key={r.label}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-semibold">
                {r.label}
                <span className="ml-1.5 font-normal text-muted-foreground">{r.note}</span>
              </span>
              <span className={cn("font-display text-base font-semibold tabular-nums", r.tone)}>
                {taka(r.value)}
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className={cn("pay-fill h-full rounded-full", r.bar)}
                style={{ width: `${r.value > 0 ? Math.max(3, (r.value / max) * 100) : 0}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Total({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="font-display text-xl font-semibold tabular-nums">{value}</p>
      <p className="text-[11px] text-muted-foreground">{label}</p>
    </div>
  );
}
