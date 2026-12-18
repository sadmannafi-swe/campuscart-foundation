/**
 * Analytics: time windows in Bangladesh time (UTC+6, no DST), bucketing helpers and the
 * seller / admin reports. Everything is computed from real records (orders, follows,
 * reviews, conversations, users, stores, verified payments) at request time.
 */
import type {
  AdminAnalytics,
  AnalyticsRange,
  Breakdown,
  Heatmap,
  Kpi,
  SellerAnalytics,
  SeriesPoint,
} from "../../shared/analytics";
import {
  ORDER_STATUSES,
  PROMOTION_PACKAGES,
  PLATFORM_FEE_PERCENT,
  normalizeOrderStatus,
  type OrderStatus,
} from "../../shared/types";
import { PRODUCT_CATEGORY_NAMES } from "../../shared/catalog";
import { revenueSummary } from "./billing";
import { db, num, numOrNull, ORDER_INCLUDE, orders as orderRows, type OrderDoc } from "./db";
import { NOT_HIDDEN } from "./productVisibility";

const DHAKA = 6 * 3600_000;
const DAY = 86_400_000;
const money = (n: number) => Math.round(n * 100) / 100;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Dhaka wall-clock parts of an instant. */
const dk = (d: Date) => new Date(d.getTime() + DHAKA);

export interface Window {
  range: AnalyticsRange;
  bucket: "day" | "month";
  from: Date;
  to: Date; // exclusive (now)
  prevFrom: Date;
  /** bucket start instants (UTC) of the current window */
  starts: Date[];
}

/** The current window ending now, its previous twin and its buckets. */
export function windowFor(range: AnalyticsRange, now = new Date()): Window {
  const d = dk(now);
  const todayStart = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - DHAKA,
  );
  if (range === "12m") {
    const starts: Date[] = [];
    for (let i = 11; i >= 0; i--)
      starts.push(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1) - DHAKA));
    const from = starts[0]!;
    const prevFrom = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 23, 1) - DHAKA);
    return { range, bucket: "month", from, to: now, prevFrom, starts };
  }
  const days = range === "7d" ? 7 : range === "30d" ? 30 : 90;
  const from = new Date(todayStart.getTime() - (days - 1) * DAY);
  const starts = Array.from({ length: days }, (_, i) => new Date(from.getTime() + i * DAY));
  return {
    range,
    bucket: "day",
    from,
    to: now,
    prevFrom: new Date(from.getTime() - days * DAY),
    starts,
  };
}

/** Index of the bucket an instant falls in (current window), or -1. */
function bucketIndex(w: Window, t: Date): number {
  if (t < w.from || t >= w.to) return -1;
  if (w.bucket === "day") return Math.floor((t.getTime() - w.from.getTime()) / DAY);
  const a = dk(w.from);
  const b = dk(t);
  return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
}
/** Same for the previous window (aligned to the current buckets by position). */
function prevBucketIndex(w: Window, t: Date): number {
  if (t < w.prevFrom || t >= w.from) return -1;
  if (w.bucket === "day") return Math.floor((t.getTime() - w.prevFrom.getTime()) / DAY);
  const a = dk(w.prevFrom);
  const b = dk(t);
  return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
}

function labels(w: Window): { key: string; label: string }[] {
  return w.starts.map((s) => {
    const d = dk(s);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth();
    return w.bucket === "month"
      ? {
          key: `${y}-${String(m + 1).padStart(2, "0")}`,
          label: `${MONTHS[m]} ${String(y).slice(2)}`,
        }
      : {
          key: `${y}-${String(m + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`,
          label: `${d.getUTCDate()} ${MONTHS[m]}`,
        };
  });
}

/** Sum `amount(item)` per bucket for current and previous windows. */
export function series<T>(
  w: Window,
  items: T[],
  at: (x: T) => Date | null | undefined,
  amount: (x: T) => number = () => 1,
): SeriesPoint[] {
  const cur = new Array(w.starts.length).fill(0) as number[];
  const prev = new Array(w.starts.length).fill(0) as number[];
  for (const x of items) {
    const t = at(x);
    if (!t) continue;
    const i = bucketIndex(w, t);
    if (i >= 0 && i < cur.length) cur[i]! += amount(x);
    else {
      const j = prevBucketIndex(w, t);
      if (j >= 0 && j < prev.length) prev[j]! += amount(x);
    }
  }
  return labels(w).map((l, i) => ({ ...l, value: money(cur[i]!), previous: money(prev[i]!) }));
}

const inCur = (w: Window, t: Date | null | undefined) => !!t && t >= w.from && t < w.to;
const inPrev = (w: Window, t: Date | null | undefined) => !!t && t >= w.prevFrom && t < w.from;

function kpi<T>(
  w: Window,
  items: T[],
  at: (x: T) => Date | null | undefined,
  f: (xs: T[]) => number,
): Kpi {
  return {
    value: money(f(items.filter((x) => inCur(w, at(x))))),
    previous: money(f(items.filter((x) => inPrev(w, at(x))))),
  };
}

const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((n, x) => n + f(x), 0);
const live = (o: OrderDoc) => o.status !== "cancelled";
/** Only delivered orders count as sold; they're dated by when they were delivered. */
const isDelivered = (o: OrderDoc) => o.status === "delivered";
const deliveredAt = (o: OrderDoc) => o.delivered_at ?? o.updated_at;
const valueOf = (os: OrderDoc[]) => sum(os, (o) => o.subtotal);
const aov = (os: OrderDoc[]) => (os.length ? valueOf(os) / os.length : 0);
/** Older rows may still say pending/processing/shipped: those are Confirmed now. */
const statusOf = (o: OrderDoc) => normalizeOrderStatus(o.status);
const isConfirmed = (o: OrderDoc) => statusOf(o) === "confirmed";
const cancelRate = (os: OrderDoc[]) =>
  os.length ? (os.filter((o) => o.status === "cancelled").length / os.length) * 100 : 0;
const repeatRate = (os: OrderDoc[]) => {
  const per = new Map<string, number>();
  for (const o of os) per.set(o.buyer_id, (per.get(o.buyer_id) ?? 0) + 1);
  return per.size ? ([...per.values()].filter((n) => n > 1).length / per.size) * 100 : 0;
};

/** Saturday-first rows to match the Bangladesh week. */
const WEEK_ROW = [1, 2, 3, 4, 5, 6, 0]; // getUTCDay() of Sun..Sat → row (Sat=0)
export function heatmap(orders: OrderDoc[]): Heatmap {
  const h = Array.from({ length: 7 }, () => new Array(8).fill(0) as number[]);
  for (const o of orders) {
    const d = dk(o.created_at);
    h[WEEK_ROW[d.getUTCDay()]!]![Math.floor(d.getUTCHours() / 3)]! += 1;
  }
  return h;
}

const STATUS_LABEL: Record<OrderStatus, string> = {
  confirmed: "Confirmed (pending money)",
  delivered: "Delivered (sold)",
  cancelled: "Cancelled",
};
function statusBreakdown(os: OrderDoc[]): Breakdown[] {
  return ORDER_STATUSES.map((s) => {
    const xs = os.filter((o) => statusOf(o) === s);
    return {
      key: s,
      label: STATUS_LABEL[s]!,
      value: xs.length,
      extra: money(sum(xs, (o) => o.subtotal)),
    };
  });
}
function paymentBreakdown(os: OrderDoc[]): Breakdown[] {
  const xs = os.filter(live);
  return (
    [
      ["cod", "Cash on delivery"],
      ["bkash", "bKash"],
      ["nagad", "Nagad"],
    ] as const
  ).map(([k, label]) => {
    const m = xs.filter((o) => (o.payment?.method ?? "cod") === k);
    return { key: k, label, value: m.length, extra: money(sum(m, (o) => o.subtotal)) };
  });
}
/** Best sellers among the given (delivered) orders. */
function topProducts(os: OrderDoc[], limit = 6): Breakdown[] {
  const by = new Map<string, Breakdown>();
  for (const o of os)
    for (const i of o.items) {
      const k = i.product_id ?? i.product_name;
      const b = by.get(k) ?? { key: k, label: i.product_name, value: 0, extra: 0 };
      b.value = money(b.value + i.line_total);
      b.extra = (b.extra ?? 0) + i.quantity;
      by.set(k, b);
    }
  return [...by.values()].sort((a, b) => b.value - a.value).slice(0, limit);
}

/* ------------------------------------------------------------------ seller */

export async function sellerAnalytics(
  storeId: string,
  range: AnalyticsRange,
): Promise<SellerAnalytics> {
  const w = windowFor(range);
  const p = db();
  const [orders, follows, products, convs] = await Promise.all([
    p.order
      .findMany({
        where: {
          store_id: storeId,
          OR: [{ created_at: { gte: w.prevFrom } }, { delivered_at: { gte: w.prevFrom } }],
        },
        include: ORDER_INCLUDE,
        take: 20000,
      })
      .then(orderRows.docs),
    p.storeFollow.findMany({ where: { store_id: storeId }, select: { created_at: true } }),
    p.product.findMany({
      where: { store_id: storeId },
      select: { id: true, is_active: true, in_stock: true, moderation: true },
    }),
    p.conversation
      .findMany({
        where: { store_id: storeId, first_message_at: { gte: w.prevFrom } },
        select: { id: true, first_message_at: true },
      })
      .then((rows) => rows.map((c) => ({ _id: c.id, first_message_at: c.first_message_at }))),
  ]);
  const openOrders = (
    await p.order.findMany({
      where: { store_id: storeId, status: { notIn: ["delivered", "cancelled"] } },
      select: { subtotal: true, status: true },
    })
  )
    // Only these two fields are read (valueOf, isConfirmed).
    .map((o) => ({ subtotal: num(o.subtotal), status: o.status }) as unknown as OrderDoc)
    .filter(isConfirmed);
  const reviews = await p.review.findMany({
    where: { product_id: { in: products.map((x) => x.id) } },
    select: { rating: true, created_at: true },
  });

  // First human reply time per conversation started in the current window.
  const curConvs = convs.filter((c) => inCur(w, c.first_message_at));
  const firstReplies = curConvs.length
    ? (
        await p.message.groupBy({
          by: ["conversation_id"],
          where: {
            conversation_id: { in: curConvs.map((c) => c._id) },
            sender_role: "seller",
            // auto_reply is NULL on most messages: `not: true` alone would skip those.
            OR: [{ auto_reply: null }, { auto_reply: false }],
          },
          _min: { created_at: true },
        })
      ).map((r) => ({ _id: r.conversation_id, at: r._min.created_at! }))
    : [];
  const startedAt = new Map(curConvs.map((c) => [c._id, c.first_message_at]));
  const waits = firstReplies
    .map((r) => (r.at.getTime() - (startedAt.get(r._id)?.getTime() ?? r.at.getTime())) / 60000)
    .filter((m) => m >= 0);

  const created = (o: OrderDoc) => o.created_at;
  const delivered = orders.filter(isDelivered);
  const curOrders = orders.filter((o) => inCur(w, o.created_at));
  const curDelivered = delivered.filter((o) => inCur(w, deliveredAt(o)));
  const sales = kpi(w, delivered, deliveredAt, valueOf);

  // cumulative followers per bucket
  const followsBefore = follows.filter((f) => f.created_at < w.from).length;
  const daily = series(w, follows, (f) => f.created_at);
  let run = followsBefore;
  const followersSeries = daily.map((p) => ({
    ...p,
    value: (run += p.value),
    previous: p.previous,
  }));

  const ratings = reviews.map((r) => r.rating);
  return {
    range,
    bucket: w.bucket,
    from: w.from.toISOString(),
    to: w.to.toISOString(),
    kpis: {
      sales,
      pending_money: money(valueOf(openOrders)),
      pending_orders: openOrders.length,
      orders: kpi(w, orders, created, (xs) => xs.length),
      avg_order_value: kpi(w, delivered, deliveredAt, aov),
      units: kpi(w, delivered, deliveredAt, (xs) =>
        sum(xs, (o) => sum(o.items, (i) => i.quantity)),
      ),
      cancel_rate: kpi(w, orders, created, cancelRate),
      repeat_buyer_rate: kpi(w, delivered, deliveredAt, repeatRate),
      new_followers: kpi(
        w,
        follows,
        (f) => f.created_at,
        (xs) => xs.length,
      ),
      followers_total: follows.length,
      rating: ratings.length ? money(sum(ratings, (r) => r) / ratings.length) : 0,
      review_count: ratings.length,
      new_reviews: kpi(
        w,
        reviews,
        (r) => r.created_at,
        (xs) => xs.length,
      ),
      conversations: kpi(
        w,
        convs,
        (c) => c.first_message_at,
        (xs) => xs.length,
      ),
      avg_response_minutes: waits.length ? Math.round(sum(waits, (m) => m) / waits.length) : null,
      est_fee: {
        value: money((sales.value * PLATFORM_FEE_PERCENT) / 100),
        previous: money((sales.previous * PLATFORM_FEE_PERCENT) / 100),
      },
      // Live listings only: an admin-hidden product isn't active in the marketplace.
      active_products: products.filter((p) => p.is_active && p.moderation !== "hidden").length,
      out_of_stock_products: products.filter(
        (p) => p.is_active && p.moderation !== "hidden" && !p.in_stock,
      ).length,
    },
    sales_series: series(w, delivered, deliveredAt, (o) => o.subtotal),
    orders_series: series(w, orders, created),
    followers_series: followersSeries,
    status: statusBreakdown(curOrders),
    payments: paymentBreakdown(curOrders),
    top_products: topProducts(curDelivered),
    rating_distribution: [5, 4, 3, 2, 1].map((s) => ({
      key: String(s),
      label: `${s}★`,
      value: ratings.filter((r) => r === s).length,
    })),
    heatmap: heatmap(curOrders),
  };
}

/* ------------------------------------------------------------------ admin */

export async function adminAnalytics(range: AnalyticsRange): Promise<AdminAnalytics> {
  const w = windowFor(range);
  const p = db();
  const [orders, users, stores, payments, convs, totalUsers, liveProducts] = await Promise.all([
    p.order
      .findMany({
        where: {
          OR: [{ created_at: { gte: w.prevFrom } }, { delivered_at: { gte: w.prevFrom } }],
        },
        include: ORDER_INCLUDE,
        take: 50000,
      })
      .then(orderRows.docs),
    p.user.findMany({ where: { createdAt: { gte: w.prevFrom } }, select: { createdAt: true } }),
    p.store
      .findMany({
        select: { id: true, name: true, status: true, created_at: true, university_slug: true },
      })
      .then((rows) => rows.map(({ id, ...st }) => ({ _id: id, ...st }))),
    p.paymentSubmission
      .findMany({
        where: { status: "confirmed", type: "promotion", verified_at: { gte: w.prevFrom } },
        select: {
          verified_amount: true,
          submitted_amount: true,
          verified_at: true,
          package_id: true,
        },
      })
      .then((rows) =>
        rows.map((r) => ({
          ...r,
          verified_amount: numOrNull(r.verified_amount),
          submitted_amount: num(r.submitted_amount),
        })),
      ),
    p.conversation.findMany({
      where: { first_message_at: { gte: w.prevFrom } },
      select: { first_message_at: true },
    }),
    p.user.count(),
    p.product.count({ where: { AND: [NOT_HIDDEN], is_active: true } }),
  ]);
  const now = w.to;
  const [paidBills, owed, livePromos, revenueNow] = await Promise.all([
    p.platformInvoice
      .findMany({
        where: { status: "paid", paid_at: { gte: w.prevFrom } },
        select: { paid_amount: true, fee: true, paid_at: true },
      })
      .then((rows) =>
        rows.map((r) => ({ ...r, paid_amount: numOrNull(r.paid_amount), fee: num(r.fee) })),
      ),
    p.platformInvoice
      .groupBy({
        by: ["store_id"],
        where: { status: { in: ["pending", "rejected"] }, fee: { gt: 0 } },
        _sum: { fee: true },
        _count: { _all: true },
        orderBy: { _sum: { fee: "desc" } },
        take: 8,
      })
      .then((rows) =>
        rows.map((r) => ({ _id: r.store_id, v: num(r._sum.fee ?? 0), n: r._count._all })),
      ),
    p.promotion.findMany({
      where: { status: "active", starts_at: { lte: now }, expires_at: { gt: now } },
      select: { store_id: true },
    }),
    revenueSummary(),
  ]);
  const created = (o: OrderDoc) => o.created_at;
  const cur = orders.filter((o) => inCur(w, o.created_at));
  const delivered = orders.filter(isDelivered);
  const curDelivered = delivered.filter((o) => inCur(w, deliveredAt(o)));
  const openAgg = await p.order.aggregate({
    where: { status: { notIn: ["delivered", "cancelled"] } },
    _count: { _all: true },
    _sum: { subtotal: true },
  });
  const open = [{ n: openAgg._count._all, v: num(openAgg._sum.subtotal ?? 0) }];
  const storeName = new Map(stores.map((s) => [s._id, s.name]));

  const productIds = [
    ...new Set(curDelivered.flatMap((o) => o.items.map((i) => i.product_id)).filter(Boolean)),
  ] as string[];
  const prodCat = new Map(
    (
      await p.product.findMany({
        where: { id: { in: productIds } },
        select: { id: true, category: true },
      })
    ).map((x) => [x.id, x.category]),
  );
  const catName = new Map(Object.entries(PRODUCT_CATEGORY_NAMES));

  const group = (key: (o: OrderDoc) => string, label: (k: string) => string, limit = 8) => {
    const by = new Map<string, Breakdown>();
    for (const o of curDelivered) {
      const k = key(o);
      const b = by.get(k) ?? { key: k, label: label(k), value: 0, extra: 0 };
      b.value = money(b.value + o.subtotal);
      b.extra = (b.extra ?? 0) + 1;
      by.set(k, b);
    }
    return [...by.values()].sort((a, b) => b.value - a.value).slice(0, limit);
  };
  const catBy = new Map<string, Breakdown>();
  for (const o of curDelivered)
    for (const i of o.items) {
      const k = (i.product_id && prodCat.get(i.product_id)) || "other";
      const b = catBy.get(k) ?? { key: k, label: catName.get(k) ?? "Other", value: 0, extra: 0 };
      b.value = money(b.value + i.line_total);
      b.extra = (b.extra ?? 0) + i.quantity;
      catBy.set(k, b);
    }

  const storeAt = (s: { created_at: Date }) => s.created_at;
  const userAt = (u: Record<string, unknown>) =>
    u["createdAt"] instanceof Date ? u["createdAt"] : null;
  const payAt = (p: { verified_at: Date | null }) => p.verified_at;
  const promoAmount = (p: { verified_amount: number | null; submitted_amount: number }) =>
    p.verified_amount ?? p.submitted_amount;
  const billAt = (b: { paid_at: Date | null }) => b.paid_at;
  const billAmount = (b: { paid_amount: number | null; fee: number }) => b.paid_amount ?? b.fee;
  const feeSeries = series(w, paidBills, billAt, billAmount);
  const promoSeries = series(w, payments, payAt, promoAmount);
  const pkgBy = new Map<string, Breakdown>(
    PROMOTION_PACKAGES.map((p) => [p.id, { key: p.id, label: p.name, value: 0, extra: 0 }]),
  );
  for (const p of payments) {
    if (!inCur(w, p.verified_at) || !p.package_id) continue;
    const b = pkgBy.get(p.package_id);
    if (!b) continue;
    b.value = money(b.value + promoAmount(p));
    b.extra = (b.extra ?? 0) + 1;
  }
  const feesKpi = kpi(w, paidBills, billAt, (xs) => sum(xs, billAmount));
  const promosKpi = kpi(w, payments, payAt, (xs) => sum(xs, promoAmount));
  const activeStores = (xs: OrderDoc[]) => new Set(xs.map((o) => o.store_id)).size;
  const buyers = (xs: OrderDoc[]) => new Set(xs.map((o) => o.buyer_id)).size;

  return {
    range,
    bucket: w.bucket,
    from: w.from.toISOString(),
    to: w.to.toISOString(),
    kpis: {
      gmv: kpi(w, delivered, deliveredAt, valueOf),
      pending_money: money(open[0]?.v ?? 0),
      pending_orders: open[0]?.n ?? 0,
      orders: kpi(w, orders, created, (xs) => xs.length),
      avg_order_value: kpi(w, delivered, deliveredAt, aov),
      platform_revenue: {
        value: money(feesKpi.value + promosKpi.value),
        previous: money(feesKpi.previous + promosKpi.previous),
      },
      new_users: kpi(w, users, userAt, (xs) => xs.length),
      new_stores: kpi(w, stores, storeAt, (xs) => xs.length),
      active_stores: kpi(w, orders, created, activeStores),
      buyers: kpi(w, orders, created, buyers),
      conversations: kpi(
        w,
        convs,
        (c) => c.first_message_at,
        (xs) => xs.length,
      ),
      cancel_rate: kpi(w, orders, created, cancelRate),
      total_users: totalUsers,
      approved_stores: stores.filter((s) => s.status === "approved").length,
      pending_stores: stores.filter((s) => s.status === "pending").length,
      live_products: liveProducts,
    },
    gmv_series: series(w, delivered, deliveredAt, (o) => o.subtotal),
    orders_series: series(w, orders, created),
    users_series: series(w, users, userAt),
    stores_series: series(w, stores, storeAt),
    revenue_series: feeSeries.map((f, i) => ({
      ...f,
      value: money(f.value + promoSeries[i]!.value),
      previous: money(f.previous + promoSeries[i]!.previous),
    })),
    revenue: {
      fees_collected: feesKpi,
      fees_collected_count: kpi(w, paidBills, billAt, (xs) => xs.length),
      promotions_collected: promosKpi,
      promotions_collected_count: kpi(w, payments, payAt, (xs) => xs.length),
      fee_series: feeSeries,
      promotion_series: promoSeries,
      packages: [...pkgBy.values()],
      top_unpaid: owed.map((o) => ({
        key: o._id,
        label: storeName.get(o._id) ?? "Store",
        value: money(o.v),
        extra: o.n,
      })),
      live_promotions: livePromos.length,
      featured_stores: new Set(livePromos.map((p) => p.store_id)).size,
      now: revenueNow,
    },
    status: statusBreakdown(cur),
    payments: paymentBreakdown(cur),
    top_stores: group(
      (o) => o.store_id,
      (k) => storeName.get(k) ?? "Store",
    ),
    top_products: topProducts(curDelivered, 8),
    categories: [...catBy.values()].sort((a, b) => b.value - a.value),
    universities: group(
      (o) => o.university_slug,
      (k) => k.toUpperCase(),
    ),
    heatmap: heatmap(cur),
  };
}
