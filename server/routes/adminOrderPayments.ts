import { Router } from "express";
import { z } from "zod";
import {
  ADMIN_REVIEW_NOTE_MAX,
  VERIFICATION_STATUSES,
  type AdminPaymentVerificationDetail,
  type AdminPaymentVerificationList,
} from "../../shared/paymentVerification";
import { logAdmin } from "../lib/adminAudit";
import type { Prisma } from "../generated/prisma/client";
import {
  db,
  ORDER_INCLUDE,
  orders as orderRows,
  paymentStatusIs,
  type OrderDoc,
  type PaymentHistoryDoc,
} from "../lib/db";
import { escapeLike } from "../lib/modules";
import { badRequest, me, notFound, parse, requireAdmin, uuid } from "../lib/http";
import {
  ONLINE_PAYMENT,
  storeNames,
  userNames,
  verificationCounts,
  verificationDetail,
  verificationItem,
} from "../lib/paymentVerification";

/**
 * Admin oversight of buyers' bKash/Nagad payments (mounted at /api/admin/order-payments).
 * Admins read every store's records, the screenshots and the history, and can add a
 * review note. Only the store's seller verifies or rejects (money reaches their own
 * wallet), so nothing here changes a payment's status. Moderators have no access:
 * financial records are Admin-only.
 */
export const adminOrderPaymentsRouter = Router();
adminOrderPaymentsRouter.use(requireAdmin);

const decidedBy = (o: OrderDoc) =>
  o.payment?.status === "verified"
    ? (o.payment.verified_by ?? null)
    : o.payment?.status === "rejected"
      ? (o.payment.rejected_by ?? null)
      : null;

adminOrderPaymentsRouter.get("/", async (req, res) => {
  const q = parse(
    z.object({
      status: z.enum(VERIFICATION_STATUSES).default("pending_verification"),
      /** order ref / TrxID / buyer name or phone / store name */
      q: z.string().trim().max(60).optional(),
    }),
    req.query,
  );
  const and: Prisma.OrderWhereInput[] = [ONLINE_PAYMENT, paymentStatusIs(q.status)];
  if (q.q) {
    const term = q.q.replace(/^#/, "");
    const like = { contains: escapeLike(term), mode: "insensitive" as const };
    const [stores, trx] = await Promise.all([
      db().store.findMany({ where: { name: like }, select: { id: true }, take: 50 }),
      // TrxIDs live in the payment JSON: matched case-insensitively like the other fields.
      db().$queryRaw<{ id: string }[]>`
        SELECT id FROM orders
        WHERE payment->>'trx_id' ILIKE ${`%${escapeLike(term)}%`}
        LIMIT 300`,
    ]);
    const idPrefix = term.replace(/[^0-9a-f-]/gi, "").toLowerCase();
    and.push({
      OR: [
        { id: { startsWith: idPrefix } },
        { id: { in: trx.map((t) => t.id) } },
        { customer_name: like },
        { customer_phone: like },
        { store_id: { in: stores.map((s) => s.id) } },
      ],
    });
  }
  const [counts, orders] = await Promise.all([
    verificationCounts({}),
    db()
      .order.findMany({
        where: { AND: and },
        include: ORDER_INCLUDE,
        orderBy: { created_at: "desc" },
        take: 300,
      })
      .then(orderRows.docs),
  ]);
  const [stores, names] = await Promise.all([
    storeNames(orders.map((o) => o.store_id)),
    userNames(orders.flatMap((o) => [o.seller_user_id, decidedBy(o) ?? ""])),
  ]);
  const out: AdminPaymentVerificationList = {
    counts,
    items: orders.map((o) => ({
      ...verificationItem(o, stores.get(o.store_id) ?? ""),
      seller_name: names.get(o.seller_user_id) ?? "",
      decided_by_name: names.get(decidedBy(o) ?? "") ?? null,
    })),
  };
  res.setHeader("Cache-Control", "no-store");
  res.json(out);
});

async function loadOrder(raw: string | undefined): Promise<OrderDoc> {
  const id = uuid.safeParse(raw);
  if (!id.success) throw notFound("Payment not found");
  const order = orderRows.maybe(
    await db().order.findFirst({
      where: { AND: [{ id: id.data }, ONLINE_PAYMENT] },
      include: ORDER_INCLUDE,
    }),
  );
  if (!order) throw notFound("Payment not found");
  return order;
}

async function detail(order: OrderDoc): Promise<AdminPaymentVerificationDetail> {
  const [stores, names] = await Promise.all([
    storeNames([order.store_id]),
    userNames([order.seller_user_id, decidedBy(order) ?? ""]),
  ]);
  return {
    ...(await verificationDetail(order, stores.get(order.store_id) ?? "")),
    seller_name: names.get(order.seller_user_id) ?? "",
    decided_by_name: names.get(decidedBy(order) ?? "") ?? null,
  };
}

adminOrderPaymentsRouter.get("/:id", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json(await detail(await loadOrder(req.params["id"])));
});

/** A review note on the record (audited); the payment's status is left as it is. */
adminOrderPaymentsRouter.post("/:id/review", async (req, res) => {
  const { note } = parse(
    z.object({ note: z.string().trim().max(ADMIN_REVIEW_NOTE_MAX) }),
    req.body,
  );
  if (note.length < 3) throw badRequest("Write a short review note (3+ characters).");
  const order = await loadOrder(req.params["id"]);
  const entry: PaymentHistoryDoc = {
    action: "admin_review",
    actor: "admin",
    actor_id: me(req).id,
    note,
    at: new Date(),
  };
  // Only the history grows: status, amounts and the rest of the order are untouched.
  const changed = await db().$executeRaw`
    UPDATE orders
    SET payment = payment || jsonb_build_object(
          'history',
          COALESCE(payment->'history', '[]'::jsonb) || jsonb_build_array(${JSON.stringify(entry)}::jsonb)
        )
    WHERE id = ${order._id} AND payment IS NOT NULL`;
  const updated =
    changed === 1
      ? orderRows.maybe(
          await db().order.findUnique({ where: { id: order._id }, include: ORDER_INCLUDE }),
        )
      : null;
  if (!updated) throw notFound("Payment not found");
  await logAdmin(req, "order_payment_review", "order", order._id, note);
  res.json(await detail(updated));
});
