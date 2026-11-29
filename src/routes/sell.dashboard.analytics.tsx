import { useState, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Ban,
  Banknote,
  Clock,
  CreditCard,
  Heart,
  MessageCircle,
  Package,
  Receipt,
  Repeat,
  ShoppingBag,
  Star,
  TrendingUp,
  Wallet,
} from "lucide-react";
import type { AnalyticsRange, SellerAnalytics } from "@shared/analytics";
import { SellerShell } from "@/components/seller/SellerShell";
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

export const Route = createFileRoute("/sell/dashboard/analytics")({
  head: () => ({
    meta: [{ title: "Analytics — CampusCart Seller" }, { name: "robots", content: "noindex" }],
  }),
  component: SellerAnalyticsPage,
});

const pct = (n: number) => `${n.toFixed(1)}%`;
const int = (n: number) => Math.round(n).toLocaleString("en-US");

function SellerAnalyticsPage() {
  const [range, setRange] = useState<AnalyticsRange>("30d");
  const { data, isLoading, isError } = useQuery({
    queryKey: ["seller-analytics", range],
    queryFn: () => api<SellerAnalytics>(`/seller/analytics?range=${range}`),
    placeholderData: (prev) => prev,
  });

  return (
    <SellerShell title="Analytics">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-semibold">Store analytics</h2>
          <p className="text-xs text-muted-foreground">
            Compared with the previous {range === "12m" ? "12 months" : range.replace("d", " days")}
            .
          </p>
        </div>
        <div className="sm:w-80">
          <RangeTabs value={range} onChange={setRange} />
        </div>
      </div>

      {isError && <p className="card-surface p-6 text-center text-sm">Couldn't load analytics.</p>}
      {isLoading && !data && <Skeletons />}
      {data && <Body a={data} />}
    </SellerShell>
  );
}

function Body({ a }: { a: SellerAnalytics }) {
  const k = a.kpis;
  const spark = a.sales_series.map((p) => p.value);
  return (
    <div key={a.range} className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile
          index={0}
          label="Sold (delivered)"
          kpi={k.sales}
          format={taka}
          icon={<TrendingUp className="size-4" />}
          spark={spark}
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
          label="Units sold (delivered)"
          kpi={k.units}
          icon={<Package className="size-4" />}
        />
        <KpiTile
          index={4}
          label="Pending money (confirmed)"
          kpi={{ value: k.pending_money, previous: k.pending_money }}
          format={taka}
          icon={<Wallet className="size-4" />}
          badge={
            <span className="rounded-full bg-warning/15 px-1.5 py-0.5 text-[11px] font-bold text-warning">
              {k.pending_orders} to deliver
            </span>
          }
        />
        <KpiTile
          index={5}
          label="Est. platform fee (5%)"
          kpi={k.est_fee}
          format={taka}
          icon={<CreditCard className="size-4" />}
          invert
        />
        <KpiTile
          index={6}
          label="Repeat buyers"
          kpi={k.repeat_buyer_rate}
          format={pct}
          icon={<Repeat className="size-4" />}
        />
        <KpiTile
          index={7}
          label="Cancellation rate"
          kpi={k.cancel_rate}
          format={pct}
          icon={<Ban className="size-4" />}
          invert
        />
      </div>

      <Panel
        title="Sales over time"
        hint="Delivered orders only, by delivery date. Confirmed orders are pending money."
        delay={120}
      >
        <TrendChart data={a.sales_series} format={taka} name="Sales" />
        <SeriesTable data={a.sales_series} format={taka} name="Sales" />
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Orders" hint="All orders placed, including cancelled." delay={160}>
          <ColumnChart data={a.orders_series} format={int} name="Orders" />
        </Panel>
        <Panel title="How buyers pay" hint="Orders this period by payment method." delay={200}>
          <Donut items={a.payments} centerLabel="orders" format={(b) => taka(b.extra ?? 0)} />
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Top products" hint="By delivered sales this period." delay={220}>
          <HBarList items={a.top_products} format={taka} extra={(b) => `${b.extra} sold`} />
        </Panel>
        <Panel
          title="Order status"
          hint="Orders placed this period: Confirmed = pending money, Delivered = sold."
          delay={240}
        >
          <HBarList items={a.status} format={int} extra={(b) => taka(b.extra ?? 0)} />
        </Panel>
      </div>

      <Panel title="When orders come in" hint="Day of week × time of day." delay={260}>
        <HeatmapGrid data={a.heatmap} />
      </Panel>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel
          title="Followers"
          hint={`${k.followers_total} total · ${k.new_followers.value} new`}
          delay={280}
        >
          <LineMini data={a.followers_series} name="Followers" />
        </Panel>
        <Panel
          title="Reviews"
          hint={`${k.rating ? k.rating.toFixed(1) : "–"}★ average · ${k.review_count} reviews`}
          delay={300}
        >
          <HBarList items={a.rating_distribution} format={int} empty="No reviews yet." />
        </Panel>
        <Panel title="Buyer messages" delay={320}>
          <div className="grid grid-cols-2 gap-3">
            <MiniStat
              icon={<MessageCircle className="size-4" />}
              label="New conversations"
              value={int(k.conversations.value)}
            />
            <MiniStat
              icon={<Clock className="size-4" />}
              label="Avg. first reply"
              value={k.avg_response_minutes === null ? "–" : fmtMinutes(k.avg_response_minutes)}
            />
            <MiniStat
              icon={<Heart className="size-4" />}
              label="New followers"
              value={int(k.new_followers.value)}
            />
            <MiniStat
              icon={<Star className="size-4" />}
              label="New reviews"
              value={int(k.new_reviews.value)}
            />
          </div>
        </Panel>
      </div>

      <Panel title="Catalogue" delay={340}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <MiniStat
            icon={<Package className="size-4" />}
            label="Active products"
            value={int(k.active_products)}
          />
          <MiniStat
            icon={<Ban className="size-4" />}
            label="Out of stock"
            value={int(k.out_of_stock_products)}
          />
          <MiniStat
            icon={<Banknote className="size-4" />}
            label="Sold this period"
            value={taka(k.sales.value)}
          />
          <MiniStat
            icon={<CreditCard className="size-4" />}
            label="Est. fee this period"
            value={taka(k.est_fee.value)}
          />
        </div>
      </Panel>
    </div>
  );
}

function fmtMinutes(m: number) {
  if (m < 60) return `${m} min`;
  if (m < 60 * 24) return `${(m / 60).toFixed(1)} h`;
  return `${(m / 1440).toFixed(1)} days`;
}

function MiniStat({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-xl bg-muted/50 p-3">
      <span className="text-primary">{icon}</span>
      <p className="mt-1.5 font-semibold tabular-nums">{value}</p>
      <p className="text-[11px] text-muted-foreground">{label}</p>
    </div>
  );
}

function Skeletons() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="card-surface h-28 animate-pulse" />
        ))}
      </div>
      <div className="card-surface h-72 animate-pulse" />
    </div>
  );
}
