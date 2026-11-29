import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Ban,
  CreditCard,
  MessageCircle,
  Receipt,
  ShoppingBag,
  Store,
  TrendingUp,
  UserPlus,
  Users,
} from "lucide-react";
import type { AdminAnalytics, AnalyticsRange } from "@shared/analytics";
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
  TrendChart,
  taka,
} from "@/components/analytics/Charts";
import { api } from "@/lib/api";

export const Route = createFileRoute("/admin_/analytics")({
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
          to="/admin"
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
          label="Platform revenue (verified)"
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
        <Panel
          title="Platform revenue"
          hint="Verified platform-fee and promotion payments."
          delay={180}
        >
          <ColumnChart data={a.revenue_series} format={taka} name="Revenue" />
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="New users" delay={200}>
          <LineMini data={a.users_series} name="New users" />
        </Panel>
        <Panel title="New stores" delay={220}>
          <LineMini data={a.stores_series} name="New stores" />
        </Panel>
      </div>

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

function Total({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="font-display text-xl font-semibold tabular-nums">{value}</p>
      <p className="text-[11px] text-muted-foreground">{label}</p>
    </div>
  );
}
