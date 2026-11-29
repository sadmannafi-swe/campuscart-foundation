/** Analytics shapes shared by the API and the seller/admin analytics pages. */
import type { AdminRevenue } from "./types";

export const ANALYTICS_RANGES = ["7d", "30d", "90d", "12m"] as const;
export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];
export const RANGE_LABEL: Record<AnalyticsRange, string> = {
  "7d": "7 days",
  "30d": "30 days",
  "90d": "90 days",
  "12m": "12 months",
};

/** A headline number and the same number for the previous period of equal length. */
export interface Kpi {
  value: number;
  previous: number;
}

/** One time bucket (a Dhaka day or month); `previous` = the matching bucket one period earlier. */
export interface SeriesPoint {
  key: string;
  label: string;
  value: number;
  previous: number;
}

export interface Breakdown {
  key: string;
  label: string;
  value: number;
  /** a second figure where useful (units, orders, amount) */
  extra?: number;
}

/** Orders by weekday (rows, Sat→Fri) × 3-hour slot (8 columns), Dhaka time. */
export type Heatmap = number[][];

interface Window {
  range: AnalyticsRange;
  bucket: "day" | "month";
  from: string;
  to: string;
}

export interface SellerAnalytics extends Window {
  kpis: {
    /** delivered orders' value, by delivery date — only delivered counts as sold */
    sales: Kpi;
    /** value / count of Confirmed orders not yet delivered (right now) */
    pending_money: number;
    pending_orders: number;
    orders: Kpi;
    avg_order_value: Kpi;
    units: Kpi;
    cancel_rate: Kpi;
    repeat_buyer_rate: Kpi;
    new_followers: Kpi;
    followers_total: number;
    rating: number;
    review_count: number;
    new_reviews: Kpi;
    conversations: Kpi;
    avg_response_minutes: number | null;
    est_fee: Kpi;
    active_products: number;
    out_of_stock_products: number;
  };
  sales_series: SeriesPoint[];
  orders_series: SeriesPoint[];
  followers_series: SeriesPoint[];
  status: Breakdown[];
  payments: Breakdown[];
  top_products: Breakdown[];
  rating_distribution: Breakdown[];
  heatmap: Heatmap;
}

export interface AdminAnalytics extends Window {
  kpis: {
    /** delivered orders' value, by delivery date */
    gmv: Kpi;
    pending_money: number;
    pending_orders: number;
    orders: Kpi;
    avg_order_value: Kpi;
    /** platform fees collected + promotion payments collected, this period */
    platform_revenue: Kpi;
    new_users: Kpi;
    new_stores: Kpi;
    active_stores: Kpi;
    buyers: Kpi;
    conversations: Kpi;
    cancel_rate: Kpi;
    total_users: number;
    approved_stores: number;
    pending_stores: number;
    live_products: number;
  };
  gmv_series: SeriesPoint[];
  orders_series: SeriesPoint[];
  users_series: SeriesPoint[];
  stores_series: SeriesPoint[];
  revenue_series: SeriesPoint[];
  revenue: AdminRevenueAnalytics;
  status: Breakdown[];
  payments: Breakdown[];
  top_stores: Breakdown[];
  top_products: Breakdown[];
  categories: Breakdown[];
  universities: Breakdown[];
  heatmap: Heatmap;
}

/**
 * Platform revenue in two streams. Period figures follow the range: platform fees by
 * the date the bill was settled (paid and approved), promotions by the date the admin
 * approved the payment. `now` is the running total today (collected, pending, unpaid).
 */
export interface AdminRevenueAnalytics {
  fees_collected: Kpi;
  fees_collected_count: Kpi;
  promotions_collected: Kpi;
  promotions_collected_count: Kpi;
  fee_series: SeriesPoint[];
  promotion_series: SeriesPoint[];
  /** promotions collected this period by package (value = ৳, extra = payments) */
  packages: Breakdown[];
  /** stores owing the most platform fee right now (value = ৳, extra = bills) */
  top_unpaid: Breakdown[];
  /** approved promotions running right now / stores featured by them */
  live_promotions: number;
  featured_stores: number;
  now: AdminRevenue;
}

/** % change from previous to value (null when there's no base to compare with). */
export function deltaPct(k: Kpi): number | null {
  if (!k.previous) return k.value ? null : 0;
  return ((k.value - k.previous) / Math.abs(k.previous)) * 100;
}
