/**
 * Store follows. One row per (user, store) in `store_follows`, guarded by a
 * unique index, so following twice (double click, two tabs, concurrent requests) can
 * never create a duplicate. Follower counts are counted from those rows, never
 * kept as a separate counter that could drift.
 *
 * The user always comes from the session — no endpoint accepts a user id — so a buyer
 * can only ever change their own follows.
 */
import { Router } from "express";
import type { FollowedStore, StoreFollowStatus } from "../../shared/types";
import { db, stores as storeRows, type StoreDoc } from "../lib/db";
import { badRequest, loadSession, me, newId, notFound, requireUser } from "../lib/http";
import { publicStore } from "./public";
import { NOT_HIDDEN } from "../lib/productVisibility";

/**
 * Orders that count as purchases: confirmed (placed, being fulfilled) and delivered.
 * Cancelled orders never count (the order lifecycle is Confirmed → Delivered / Cancelled;
 * older rows may still say pending/processing/shipped, which mean Confirmed).
 */
const PURCHASE_STATUSES = ["confirmed", "delivered", "pending", "processing", "shipped"];

export const followsRouter = Router();

const followerCount = (storeId: string) => db().storeFollow.count({ where: { store_id: storeId } });

const approvedStore = async (id: string) =>
  storeRows.maybe(await db().store.findFirst({ where: { id, status: "approved" } }));

async function publishedStore(id: string | undefined): Promise<StoreDoc> {
  const store = id ? await approvedStore(id) : null;
  if (!store) throw notFound("Store not found");
  return store;
}

async function status(store: StoreDoc, userId: string | null): Promise<StoreFollowStatus> {
  const [count, mine] = await Promise.all([
    followerCount(store._id),
    userId
      ? db().storeFollow.findFirst({
          where: { user_id: userId, store_id: store._id },
          select: { id: true },
        })
      : null,
  ]);
  return {
    store_id: store._id,
    follower_count: count,
    following: userId ? !!mine : null,
    can_follow: !userId || store.user_id !== userId,
  };
}

/** Follower count, plus whether the signed-in user follows (works signed out too). */
followsRouter.get("/follows/stores/:storeId", async (req, res) => {
  const store = await publishedStore(String(req.params["storeId"] ?? ""));
  let user: { id: string } | null = null;
  try {
    user = await loadSession(req);
  } catch {
    user = null;
  }
  res.json(await status(store, user?.id ?? null));
});

followsRouter.post("/follows/stores/:storeId", requireUser, async (req, res) => {
  const u = me(req);
  const store = await publishedStore(String(req.params["storeId"] ?? ""));
  if (store.user_id === u.id) throw badRequest("You can't follow your own store.");
  // Already following (unique index): following again is a no-op, not an error.
  await db().storeFollow.createMany({
    data: [{ id: newId(), user_id: u.id, store_id: store._id, created_at: new Date() }],
    skipDuplicates: true,
  });
  res.json(await status(store, u.id));
});

followsRouter.delete("/follows/stores/:storeId", requireUser, async (req, res) => {
  const u = me(req);
  const storeId = String(req.params["storeId"] ?? "");
  await db().storeFollow.deleteMany({ where: { user_id: u.id, store_id: storeId } });
  const store = await approvedStore(storeId);
  if (!store)
    return res.json({ store_id: storeId, follower_count: 0, following: false, can_follow: false });
  return res.json(await status(store, u.id));
});

/** The signed-in user's followed stores (published ones), most recent first. */
followsRouter.get("/follows", requireUser, async (req, res) => {
  const follows = await db().storeFollow.findMany({
    where: { user_id: me(req).id },
    orderBy: { created_at: "desc" },
    take: 500,
  });
  const ids = follows.map((f) => f.store_id);
  const buyerId = me(req).id;
  // Four aggregate reads for the whole list, never one per store.
  const p = db();
  const [stores, counts, listings, bought] = await Promise.all([
    p.store.findMany({ where: { id: { in: ids } } }).then(storeRows.docs),
    p.storeFollow.groupBy({
      by: ["store_id"],
      where: { store_id: { in: ids } },
      _count: { _all: true },
    }),
    p.product.groupBy({
      by: ["store_id"],
      where: { store_id: { in: ids }, is_active: true, AND: [NOT_HIDDEN] },
      _count: { _all: true },
    }),
    // Units bought per store; an order whose payment was rejected doesn't count.
    p.$queryRaw<{ store_id: string; n: number }[]>`
      SELECT o.store_id, SUM(i.quantity)::int AS n
      FROM orders o JOIN order_items i ON i.order_id = o.id
      WHERE o.buyer_id = ${buyerId}
        AND o.store_id = ANY(${ids})
        AND o.status = ANY(${PURCHASE_STATUSES})
        AND (o.payment->>'status') IS DISTINCT FROM 'rejected'
      GROUP BY o.store_id`,
  ]);
  const byId = new Map(stores.map((s) => [s._id, s]));
  const countOf = new Map(counts.map((c) => [c.store_id, c._count._all]));
  const listingsOf = new Map(listings.map((c) => [c.store_id, c._count._all]));
  const boughtOf = new Map(bought.map((c) => [c.store_id, c.n]));
  const out: FollowedStore[] = follows.flatMap((f) => {
    const s = byId.get(f.store_id);
    if (!s) return [];
    const open = s.status === "approved";
    return [
      {
        ...publicStore(s),
        // A store that is no longer open shows its name and status only.
        ...(open ? {} : { contact_links: null, whatsapp: null }),
        status: s.status,
        followed_at: f.created_at.toISOString(),
        follower_count: countOf.get(s._id) ?? 0,
        active_product_count: open ? (listingsOf.get(s._id) ?? 0) : 0,
        purchased_count: boughtOf.get(s._id) ?? 0,
      },
    ];
  });
  res.json(out);
});
