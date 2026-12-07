import { Router } from "express";
import { z } from "zod";
import { logAdmin } from "../lib/adminAudit";
import { money, netSales } from "../lib/billing";
import { col, type OrderRefundDoc } from "../lib/db";
import { HttpError, me, newId, notFound, parse, requireAdmin, uuid } from "../lib/http";
import { notifyRefund } from "../lib/notify";
import { REFUND_ENTRY_LIMIT, refundBillingInfo, refundsView } from "../lib/refunds";

/**
 * Admin-recorded refunds on delivered orders (mounted at /api/admin/orders).
 *
 * The seller pays the buyer back; an admin records it once confirmed. The refunded
 * total stays between 0 and the order's product subtotal, every entry carries a note
 * and is in the admin audit log, and buyer and seller are told. A mistaken entry is
 * fixed with a correction entry, never by editing history.
 */
export const adminRefundsRouter = Router();
adminRefundsRouter.use(requireAdmin);

const orderId = (raw: string | undefined) => {
  const r = uuid.safeParse(raw);
  if (!r.success) throw notFound("Order not found");
  return r.data;
};

adminRefundsRouter.get("/:id/refunds", async (req, res) => {
  const order = await col.orders().findOne({ _id: orderId(req.params["id"]) });
  if (!order) throw notFound("Order not found");
  res.setHeader("Cache-Control", "no-store");
  res.json(await refundsView(order));
});

const entrySchema = z.object({
  kind: z.enum(["refund", "correction"]).default("refund"),
  amount: z
    .number({ invalid_type_error: "Enter the amount in taka" })
    .positive("Enter an amount above zero")
    .max(10_000_000),
  note: z
    .string()
    .trim()
    .min(5, "Say what was refunded and how it was confirmed (at least 5 characters).")
    .max(500),
});

adminRefundsRouter.post("/:id/refunds", async (req, res) => {
  const id = orderId(req.params["id"]);
  const body = parse(entrySchema, req.body);
  const amount = money(body.amount);
  if (amount <= 0) throw new HttpError(400, "Enter an amount above zero");
  const entry: OrderRefundDoc = {
    id: newId(),
    kind: body.kind,
    amount,
    note: body.note,
    actor_id: me(req).id,
    at: new Date(),
  };
  const refunded = { $ifNull: ["$refunded_amount", 0] };
  const next =
    body.kind === "refund" ? { $add: [refunded, amount] } : { $subtract: [refunded, amount] };
  // One atomic step: the cap (0 ≤ refunded ≤ subtotal), the entry limit and the delivered
  // status are checked in the filter, so two admins at once can't overshoot.
  // `updated_at` is left alone on purpose: older delivered orders without `delivered_at`
  // are dated by it for billing, and a refund must not move them to another month.
  const updated = await col.orders().findOneAndUpdate(
    {
      _id: id,
      status: "delivered",
      [`refunds.${REFUND_ENTRY_LIMIT - 1}`]: { $exists: false },
      $expr:
        body.kind === "refund"
          ? { $lte: [next, { $add: ["$subtotal", 0.000001] }] }
          : { $gte: [next, -0.000001] },
    },
    [
      {
        $set: {
          refunded_amount: { $max: [0, { $round: [next, 2] }] },
          // $literal: the note is user text and must never be read as a field path.
          refunds: { $concatArrays: [{ $ifNull: ["$refunds", []] }, { $literal: [entry] }] },
        },
      },
    ],
    { returnDocument: "after" },
  );
  if (!updated) {
    const order = await col.orders().findOne({ _id: id });
    if (!order) throw notFound("Order not found");
    if (order.status !== "delivered")
      throw new HttpError(409, "Refunds can only be recorded on delivered orders.");
    if ((order.refunds?.length ?? 0) >= REFUND_ENTRY_LIMIT)
      throw new HttpError(409, "This order already has the most refund entries allowed.");
    if (body.kind === "correction")
      throw new HttpError(
        409,
        `A correction can take back at most the ৳${order.refunded_amount ?? 0} recorded so far.`,
      );
    const left = netSales(order);
    throw new HttpError(
      409,
      left <= 0
        ? "This order is already fully refunded."
        : `That's more than the ৳${left} still refundable on this order (delivery charge not included).`,
    );
  }
  await logAdmin(
    req,
    body.kind === "refund" ? "order_refund" : "order_refund_correction",
    "order",
    id,
    `৳${amount} · ${body.note}`,
  );
  const billing = await refundBillingInfo(updated);
  await notifyRefund(updated, body.kind, amount, billing);
  res.status(201).json(await refundsView(updated));
});
