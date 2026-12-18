import { Router } from "express";
import { hasBuyerProfile } from "../lib/staff";
import { z } from "zod";
import { isHiddenProduct, NOT_HIDDEN } from "../lib/productVisibility";
import { normalizeOrderStatus, type Order } from "../../shared/types";
import { variantLabel, variantPrice } from "../../shared/variants";
import {
  cashoutQuote,
  TRX_ID,
  WALLETS,
  WALLET_NUMBER,
  normalizeTrxId,
  type PaymentMethods,
  type StorePaymentOptions,
  type Wallet,
} from "../../shared/sellerPayments";
import {
  db,
  dbOr,
  emailOutbox,
  isUniqueViolation,
  ORDER_INCLUDE,
  orders as orderRows,
  paymentStatusNot,
  Prisma,
  PRODUCT_INCLUDE,
  products as productRows,
  reviews,
  sellers,
  stores as storeRows,
  toApi,
  withTx,
  type OrderDoc,
  type OrderItemDoc,
  type ProductDoc,
  type StoreDoc,
  type Tx,
} from "../lib/db";
import {
  badRequest,
  HttpError,
  marketplaceParam,
  me,
  newId,
  parse,
  requireUser,
} from "../lib/http";
import { notifyNewOrder, notifySameDay, notifyStatusChange } from "../lib/notify";
import {
  FULFILLMENT_METHODS,
  pickupOffered,
  quoteDelivery,
  storeZones,
  type DeliveryQuote,
} from "../../shared/delivery";
import { processEmailOutbox } from "../lib/outbox";
import { orderPromise } from "../../shared/deliveryTime";
import { logError } from "../lib/log";
import { assertOwnPrivateId, withinUploadLimit } from "../lib/cloudinary";

export const ordersRouter = Router();
// Sign-in applies to this router's own paths only, so unknown /api paths answer 404.
ordersRouter.use(["/orders", "/reviews"], requireUser);

export function orderToApi(o: OrderDoc): Order {
  // The refund history stays with the admins (its notes can mention payment details);
  // buyers and sellers see the refunded total.
  const { items, payment_trx_key: _trxKey, refunds: _refunds, ...rest } = o;
  // The screenshot is private (signed links on the verification pages only), and who
  // acted when stays in the payment history for the seller and admins.
  if (rest.payment) {
    const {
      proof_id,
      history: _history,
      verified_by: _vb,
      rejected_by: _rb,
      ...payment
    } = rest.payment;
    rest.payment = { ...payment, ...(payment.method === "cod" ? {} : { has_proof: !!proof_id }) };
  }
  const api = toApi(rest);
  // Older rows may still say pending/processing/shipped: they are Confirmed now.
  api.status = normalizeOrderStatus(rest.status);
  return {
    ...api,
    refunded_amount: rest.refunded_amount ?? 0,
    order_items: items.map((i) => ({ ...i, order_id: o._id, created_at: api.created_at })),
  } as Order;
}

const placeSchema = z.object({
  items: z
    .array(
      z.object({
        product_id: z.string().uuid(),
        /** required for products with variants; must be absent otherwise */
        variant_id: z.string().uuid().nullable().optional(),
        quantity: z.number().int().min(1).max(99),
      }),
    )
    .min(1, "No items to order")
    .max(50, "Too many items in one order"),
  name: z.string().trim().min(2, "Please fill in your name").max(80),
  phone: z.string().trim().min(6, "Please fill in your phone number").max(20),
  /** Delivery: the detailed address (area zones) or the place typed for "Others". */
  address: z.string().trim().max(300).default(""),
  /** Delivery (default) or pickup at the campus pickup point. */
  fulfillment: z.enum(FULFILLMENT_METHODS).default("delivery"),
  /** Delivery zone key (default zone or "c:<name>"), and the hall for the Hall zone. */
  zone: z.string().max(60).nullable().optional(),
  hall: z.string().max(40).nullable().optional(),
  note: z.string().trim().max(300).default(""),
  /** The marketplace the buyer is shopping in; every product must belong to it. */
  university: z.string(),
  /** "cod" (default) or a wallet every store in the order accepts for these products. */
  payment_method: z.enum(["cod", ...WALLETS]).default("cod"),
  /** Online payment: the buyer's TrxID for each store's order (store id → TrxID). */
  trx_ids: z.record(z.string(), z.string().max(40)).default({}),
  /** Online payment: the buyer's wallet number they paid from (11 digits). */
  payer_number: z.string().max(20).optional(),
  /** Online payment, optional: a screenshot of each store's payment (store id → private id). */
  proof_ids: z.record(z.string(), z.string().max(300)).default({}),
});

/**
 * The wallets a store accepts for a set of its products: its configured accounts, but
 * only if EVERY one of those products has online payment switched on.
 */
function walletsFor(store: StoreDoc, products: ProductDoc[]): PaymentMethods {
  if (products.length === 0 || products.some((p) => !p.online_payment)) return {};
  return { ...(store.payment_methods ?? {}) };
}

/** What checkout may offer for these products, store by store (accounts included). */
ordersRouter.post("/orders/payment-options", async (req, res) => {
  const { product_ids } = parse(
    z.object({ product_ids: z.array(z.string().uuid()).min(1).max(50) }),
    req.body,
  );
  const products = productRows.docs(
    await db().product.findMany({
      where: { id: { in: product_ids }, is_active: true, AND: [NOT_HIDDEN] },
      include: PRODUCT_INCLUDE,
    }),
  );
  const stores = storeRows.docs(
    await db().store.findMany({
      where: { id: { in: [...new Set(products.map((p) => p.store_id))] }, status: "approved" },
    }),
  );
  const out: StorePaymentOptions[] = stores.map((st) => ({
    store_id: st._id,
    store_name: st.name,
    methods: walletsFor(
      st,
      products.filter((p) => p.store_id === st._id),
    ),
    delivery: { zones: storeZones(st.delivery), pickup: pickupOffered(st.delivery) },
    delivery_time: st.delivery_time ?? null,
  }));
  res.json(out);
});

/** One order per store; prices always come from the database, never the client. */
ordersRouter.post("/orders", async (req, res) => {
  const buyer = me(req);
  // A seller-only account (made by Seller registration) orders once it has a Buyer profile.
  if (!(await hasBuyerProfile(buyer.id)))
    throw new HttpError(
      403,
      "Create your Buyer profile to place orders.",
      "BUYER_PROFILE_REQUIRED",
    );
  const body = parse(placeSchema, req.body);
  const marketplace = marketplaceParam(body.university);

  // One line per product + variant; quantities of repeated lines are merged.
  const lines = new Map<
    string,
    { product_id: string; variant_id: string | null; quantity: number }
  >();
  for (const i of body.items) {
    const variant_id = i.variant_id ?? null;
    const k = `${i.product_id}:${variant_id ?? ""}`;
    const prev = lines.get(k);
    lines.set(k, {
      product_id: i.product_id,
      variant_id,
      quantity: Math.min(99, (prev?.quantity ?? 0) + i.quantity),
    });
  }
  const productIds = [...new Set([...lines.values()].map((l) => l.product_id))];
  // Payment screenshots: own folder and the 8 MB limit, checked before the transaction.
  if (body.payment_method !== "cod")
    await withinUploadLimit(
      Object.values(body.proof_ids).map((id) => assertOwnPrivateId(id, buyer.id, "payment-proof")),
      true,
    );

  const created: OrderDoc[] = [];
  try {
    // One transaction (retried on a write conflict): every order, stock reservation,
    // notification and e-mail job is saved, or none is.
    await withTx(async (tx) => {
      created.length = 0;
      const products = productRows.docs(
        await tx.product.findMany({
          where: { id: { in: productIds } },
          include: PRODUCT_INCLUDE,
        }),
      );
      const stores = storeRows.docs(
        await tx.store.findMany({
          where: { id: { in: [...new Set(products.map((p) => p.store_id))] } },
        }),
      );
      const storeById = new Map(stores.map((s) => [s._id, s]));
      if (
        products.length !== productIds.length ||
        products.some(
          (p) =>
            !p.is_active ||
            !p.in_stock ||
            isHiddenProduct(p) ||
            storeById.get(p.store_id)?.status !== "approved",
        )
      ) {
        throw badRequest("One or more products are no longer available");
      }
      if (
        products.some(
          (p) =>
            p.university_slug !== marketplace ||
            storeById.get(p.store_id)?.university_slug !== marketplace,
        )
      ) {
        throw badRequest(
          "Some items belong to another university marketplace and can't be ordered here",
        );
      }
      if (stores.some((s) => s.user_id === buyer.id))
        throw badRequest("You cannot order from your own store");

      // Delivery charge per store, always from the store's own saved zones (the client
      // only says where; it never sends a charge). Pickup is free.
      const quotes = new Map<string, Extract<DeliveryQuote, { ok: true }>>();
      // A store without delivery settings offers pickup only (no free-delivery fallback).
      for (const st of stores) {
        const q = quoteDelivery(
          st.delivery,
          {
            method: body.fulfillment,
            zone: body.zone ?? null,
            hall: body.hall ?? null,
            address: body.address,
          },
          st.name,
        );
        if (!q.ok) throw badRequest(q.error);
        quotes.set(st._id, q);
      }

      // Online payment: every store must accept the chosen wallet for every product
      // ordered from it, and the buyer must give a TrxID per store. Otherwise it's COD.
      const wallet: Wallet | null = body.payment_method === "cod" ? null : body.payment_method;
      const trxFor = new Map<string, string>();
      const proofFor = new Map<string, string>();
      const payerNumber = (body.payer_number ?? "").replace(/[\s-]/g, "");
      if (wallet && !WALLET_NUMBER.test(payerNumber))
        throw badRequest(
          `Enter the ${wallet === "bkash" ? "bKash" : "Nagad"} number you paid from (11 digits, e.g. 01712345678)`,
        );
      if (wallet) {
        for (const st of stores) {
          const acc = walletsFor(
            st,
            products.filter((p) => p.store_id === st._id),
          )[wallet];
          if (!acc)
            throw badRequest(
              `${st.name} doesn't accept ${wallet === "bkash" ? "bKash" : "Nagad"} for these items — choose cash on delivery`,
            );
          const trx = normalizeTrxId(body.trx_ids[st._id] ?? "");
          if (!TRX_ID.test(trx))
            throw badRequest(`Enter the transaction ID (TrxID) of your payment to ${st.name}`);
          if ([...trxFor.values()].includes(trx))
            throw badRequest("Each store needs its own payment and TrxID");
          trxFor.set(st._id, trx);
          const proof = body.proof_ids[st._id];
          if (proof) proofFor.set(st._id, assertOwnPrivateId(proof, buyer.id, "payment-proof"));
        }
      }

      // Price every line from the database; variant lines take the variant's price and
      // reserve its stock atomically (the guard fails if another order took it first).
      const productById = new Map(products.map((p) => [p._id, p]));
      const priced: (OrderItemDoc & { store_id: string })[] = [];
      for (const line of lines.values()) {
        const p = productById.get(line.product_id)!;
        const variants = p.variants ?? [];
        let unit = p.price;
        let variantFields: Pick<OrderItemDoc, "variant_id" | "variant_label" | "variant_options"> =
          {};
        if (variants.length > 0) {
          const v = variants.find((x) => x.id === line.variant_id);
          if (!line.variant_id) throw badRequest(`Choose an option for ${p.name}`);
          if (!v) throw badRequest(`The option you chose for ${p.name} is no longer available`);
          const label = variantLabel(p.variant_options ?? [], v.options);
          // Conditional decrement in one statement: it never takes stock below zero, and a
          // concurrent order on the same variant makes one of the two retry (write conflict).
          const r = await tx.productVariant.updateMany({
            where: { product_id: p._id, id: v.id, stock: { gte: line.quantity } },
            data: { stock: { decrement: line.quantity } },
          });
          if (r.count !== 1) {
            throw badRequest(
              v.stock > 0
                ? `Only ${v.stock} left of ${p.name} (${label})`
                : `${p.name} (${label}) is out of stock`,
            );
          }
          unit = variantPrice(p.price, v);
          variantFields = { variant_id: v.id, variant_label: label, variant_options: v.options };
        } else if (line.variant_id) {
          throw badRequest(`${p.name} has no options to choose`);
        }
        priced.push({
          id: newId(),
          store_id: p.store_id,
          product_id: p._id,
          product_name: p.name,
          product_image: p.images[0] ?? null,
          unit_price: unit,
          quantity: line.quantity,
          line_total: Math.round(unit * line.quantity * 100) / 100,
          ...variantFields,
        });
      }
      // A variant product whose last unit just sold shows as out of stock.
      await tx.product.updateMany({
        where: {
          id: { in: products.filter((p) => (p.variants ?? []).length > 0).map((p) => p._id) },
          variants: { none: { stock: { gt: 0 } } },
        },
        data: { in_stock: false },
      });

      const now = new Date();
      for (const store of stores) {
        const items: OrderItemDoc[] = priced
          .filter((i) => i.store_id === store._id)
          .map(({ store_id: _s, ...item }) => item);
        const subtotal = Math.round(items.reduce((n, i) => n + i.line_total, 0) * 100) / 100;
        const acc = wallet ? store.payment_methods?.[wallet] : undefined;
        const quote = quotes.get(store._id);
        const shipping = quote?.charge ?? 0;
        const total = Math.round((subtotal + shipping) * 100) / 100;
        // Personal accounts: the buyer adds the seller's cash-out charge (recomputed here).
        const pay = wallet && acc ? cashoutQuote(wallet, acc.account_type, total) : null;
        const order: OrderDoc = {
          _id: newId(),
          buyer_id: buyer.id,
          store_id: store._id,
          seller_id: store.seller_id,
          seller_user_id: store.user_id,
          university_slug: store.university_slug,
          customer_name: body.name,
          customer_phone: body.phone,
          delivery_address: quote?.address ?? body.address,
          note: body.note,
          subtotal,
          shipping_fee: shipping,
          total,
          delivery_promise: orderPromise(store.delivery_time, {
            at: now,
            method: quote?.method ?? "delivery",
            zone: quote?.zone_key ?? null,
            productIds: items.map((i) => i.product_id).filter((id): id is string => !!id),
          }),
          ...(quote
            ? {
                fulfillment: {
                  method: quote.method,
                  zone_key: quote.zone_key,
                  zone_name: quote.zone_name,
                  hall: quote.hall,
                  charge: quote.charge,
                  free: quote.free,
                  rule: quote.rule,
                },
              }
            : {}),
          status: "confirmed",
          items,
          // A submitted TrxID is only a claim: the seller verifies it before it counts as paid.
          payment:
            wallet && acc
              ? {
                  method: wallet,
                  account_type: acc.account_type,
                  account_number: acc.number,
                  amount: pay!.total,
                  base_amount: total,
                  cashout_charge: pay!.charge,
                  trx_id: trxFor.get(store._id)!,
                  payer_number: payerNumber,
                  status: "pending_verification",
                  submitted_at: now,
                  verified_at: null,
                  proof_id: proofFor.get(store._id) ?? null,
                  history: [
                    {
                      action: "submitted",
                      actor: "buyer",
                      actor_id: buyer.id,
                      note: null,
                      at: now,
                    },
                  ],
                }
              : { method: "cod", status: "cod" },
          ...(wallet ? { payment_trx_key: `${wallet}:${trxFor.get(store._id)}` } : {}),
          created_at: now,
          updated_at: now,
        };
        await tx.order.create({ data: orderRows.data(order) });
        await notifyNewOrder(order, tx);

        const seller = sellers.maybe(
          await tx.seller.findUnique({ where: { id: store.seller_id } }),
        );
        const to = (seller?.notification_email || seller?.email || "").trim();
        if (seller?.order_email_enabled && to) {
          await tx.emailJob.create({
            data: emailOutbox.data({
              _id: newId(),
              kind: "seller_new_order",
              order_id: order._id,
              to_email: to,
              status: "pending",
              attempts: 0,
              last_error: null,
              locked_at: null,
              sent_at: null,
              created_at: now,
            }),
          });
        }
        created.push(order);
      }
    });
  } catch (err) {
    if (isUniqueViolation(err, "payment_trx_key"))
      throw new HttpError(409, "This TrxID has already been used for another order");
    throw err;
  }

  // E-mail sellers right away; anything that fails stays queued for the cron retry.
  const ids = created.map((o) => o._id);
  await Promise.race([
    processEmailOutbox({ orderIds: ids }).catch((err) =>
      logError("orders", err, "e-mail dispatch"),
    ),
    new Promise((r) => setTimeout(r, 8000)),
  ]);
  res.status(201).json({ ids });
});

/** Give a cancelled order's variant units back to stock (variants deleted since are skipped). */
export async function restockOrder(order: OrderDoc, tx?: Tx) {
  const p = dbOr(tx);
  for (const item of order.items) {
    if (!item.product_id || !item.variant_id) continue;
    const r = await p.productVariant.updateMany({
      where: { product_id: item.product_id, id: item.variant_id },
      data: { stock: { increment: item.quantity } },
    });
    if (r.count)
      await p.product.updateMany({ where: { id: item.product_id }, data: { in_stock: true } });
  }
}

ordersRouter.get("/orders", async (req, res) => {
  const orders = orderRows.docs(
    await db().order.findMany({
      where: { buyer_id: me(req).id },
      include: ORDER_INCLUDE,
      orderBy: { created_at: "desc" },
      take: 200,
    }),
  );
  res.json(orders.map(orderToApi));
});

ordersRouter.post("/orders/:id/cancel", async (req, res) => {
  const id = String(req.params["id"] ?? "");
  // Compare-and-set: only a confirmed order whose payment the seller hasn't confirmed.
  // Once the seller has confirmed receiving the money, cancelling is the seller's call
  // (they arrange the refund).
  const changed = await db().order.updateMany({
    where: {
      id,
      buyer_id: me(req).id,
      status: "confirmed",
      AND: [paymentStatusNot("verified")],
    },
    data: { status: "cancelled", updated_at: new Date() },
  });
  const order = changed.count
    ? orderRows.maybe(await db().order.findUnique({ where: { id }, include: ORDER_INCLUDE }))
    : null;
  if (!order) {
    const existing = orderRows.maybe(
      await db().order.findFirst({ where: { id, buyer_id: me(req).id }, include: ORDER_INCLUDE }),
    );
    if (existing?.status === "confirmed" && existing.payment?.status === "verified") {
      throw new HttpError(
        409,
        "Your payment was already confirmed by the seller. Message the seller to cancel and arrange a refund.",
      );
    }
    throw new HttpError(
      409,
      "Only confirmed orders can be cancelled. Delivered or cancelled orders can't change.",
    );
  }
  await restockOrder(order);
  await notifyStatusChange(order, "cancelled");
  res.json(orderToApi(order));
});

/**
 * Same-day delivery for an order that didn't qualify by itself (e.g. placed after the
 * cutoff): one side asks, the other confirms or declines, after talking it over in the
 * order's chat. Never automatic; only on delivery orders still in progress.
 */
ordersRouter.post("/orders/:id/same-day", async (req, res) => {
  const u = me(req);
  const body = parse(
    z.object({
      action: z.enum(["request", "confirm", "decline"]),
      note: z.string().trim().max(200).optional(),
    }),
    req.body,
  );
  const order = orderRows.maybe(
    await db().order.findUnique({
      where: { id: String(req.params["id"] ?? "") },
      include: ORDER_INCLUDE,
    }),
  );
  const role =
    order?.buyer_id === u.id ? "buyer" : order?.seller_user_id === u.id ? "seller" : null;
  if (!order || !role) throw new HttpError(404, "Order not found");
  if (order.status !== "confirmed")
    throw new HttpError(409, "Same-day delivery can only be arranged for orders in progress.");
  if (order.fulfillment?.method === "pickup")
    throw new HttpError(409, "This order is collected at the pickup point.");
  if (order.delivery_promise?.same_day)
    throw new HttpError(409, "This order already qualifies for same-day delivery.");
  const current = order.same_day ?? null;
  const now = new Date();
  const other = role === "buyer" ? "seller" : "buyer";
  let next: NonNullable<OrderDoc["same_day"]>;
  if (body.action === "request") {
    if (current?.status === "requested")
      throw new HttpError(409, "Same-day delivery has already been requested.");
    if (current?.status === "confirmed")
      throw new HttpError(409, "Same-day delivery is already confirmed.");
    next = {
      status: "requested",
      requested_by: role,
      requested_at: now,
      answered_at: null,
      note: body.note || null,
    };
  } else {
    if (current?.status !== "requested")
      throw new HttpError(409, "There is no same-day request to answer.");
    if (current.requested_by === role)
      throw new HttpError(403, "The other side of the order answers your request.");
    next = {
      ...current,
      status: body.action === "confirm" ? "confirmed" : "declined",
      answered_at: now,
    };
  }
  // Only changes the arrangement it read: two answers at once can't both win.
  const changed = await db().order.updateMany({
    where: {
      id: order._id,
      status: "confirmed",
      ...(current
        ? { same_day: { path: ["status"], equals: current.status } }
        : { same_day: { equals: Prisma.DbNull } }),
    },
    data: { same_day: orderRows.patch({ same_day: next }).same_day!, updated_at: now },
  });
  const updated = changed.count
    ? orderRows.maybe(
        await db().order.findUnique({ where: { id: order._id }, include: ORDER_INCLUDE }),
      )
    : null;
  if (!updated) throw new HttpError(409, "The order changed meanwhile. Reload and try again.");
  await notifySameDay(updated, other, body.action);
  res.json(orderToApi(updated));
});

const reviewSchema = z.object({
  order_id: z.string().uuid(),
  product_id: z.string().uuid(),
  rating: z
    .number()
    .int()
    .min(1, "Choose a rating from 1 to 5")
    .max(5, "Choose a rating from 1 to 5"),
  comment: z.string().trim().max(1000).default(""),
});

/** Only the buyer of a delivered order can review, once per product per order. */
ordersRouter.post("/reviews", async (req, res) => {
  const buyer = me(req);
  const body = parse(reviewSchema, req.body);
  const order = orderRows.maybe(
    await db().order.findFirst({
      where: { id: body.order_id, buyer_id: buyer.id, status: "delivered" },
      include: ORDER_INCLUDE,
    }),
  );
  if (!order) throw badRequest("Only your delivered purchases can be reviewed");
  if (!order.items.some((i) => i.product_id === body.product_id))
    throw badRequest("This product is not part of your order");
  const id = newId();
  try {
    await db().review.create({
      data: reviews.data({
        _id: id,
        order_id: body.order_id,
        product_id: body.product_id,
        buyer_id: buyer.id,
        author_name: buyer.name?.trim() || "CampusCart buyer",
        rating: body.rating,
        comment: body.comment,
        created_at: new Date(),
      }),
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new HttpError(409, "You have already reviewed this product for this order");
    }
    throw err;
  }
  res.status(201).json({ id });
});
