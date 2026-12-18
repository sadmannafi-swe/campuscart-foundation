import type { RefundBillingInfo, RefundEntryKind } from "../../shared/types";
import { monthLabel } from "./billing";
import { db, dbOr, notifications, type OrderDoc, type Tx } from "./db";
import { newId } from "./http";

const ref = (id: string) => `#${id.slice(0, 8).toUpperCase()}`;

async function add(
  userId: string,
  audience: "buyer" | "seller",
  kind: string,
  title: string,
  body: string,
  orderId: string,
  tx?: Tx,
) {
  await dbOr(tx).notification.create({
    data: notifications.data({
      _id: newId(),
      user_id: userId,
      audience,
      kind,
      title,
      body,
      order_id: orderId,
      read_at: null,
      created_at: new Date(),
    }),
  });
}

export async function notifyNewOrder(order: OrderDoc, tx?: Tx) {
  await add(
    order.seller_user_id,
    "seller",
    "new_order",
    "New order received",
    `Order ${ref(order._id)} from ${order.customer_name} · ৳${order.total}` +
      (order.payment?.status === "pending_verification"
        ? ` · ${order.payment.method === "nagad" ? "Nagad" : "bKash"} payment to verify`
        : ""),
    order._id,
    tx,
  );
}

export async function notifyStatusChange(order: OrderDoc, status: OrderDoc["status"]) {
  await add(
    order.buyer_id,
    "buyer",
    "order_status",
    "Order status updated",
    `Order ${ref(order._id)} is now ${status}`,
    order._id,
  );
  if (status === "cancelled") {
    await add(
      order.seller_user_id,
      "seller",
      "order_status",
      "Order cancelled",
      `Order ${ref(order._id)} was cancelled`,
      order._id,
    );
  }
}

/** The seller verified or rejected the buyer's bKash/Nagad payment. */
export async function notifyPaymentDecision(
  order: OrderDoc,
  storeName: string,
  action: "verify" | "reject",
  reason: string | null,
) {
  const wallet = order.payment?.method === "nagad" ? "Nagad" : "bKash";
  const amount = order.payment?.amount ?? order.total;
  if (action === "verify") {
    await add(
      order.buyer_id,
      "buyer",
      "payment_verified",
      "Payment verified",
      `${storeName} confirmed receiving your ${wallet} payment of ৳${amount} for order ${ref(order._id)}.`,
      order._id,
    );
  } else {
    await add(
      order.buyer_id,
      "buyer",
      "payment_rejected",
      "Payment not accepted",
      `${storeName} couldn't confirm your ${wallet} payment for order ${ref(order._id)}. Reason: ${reason ?? "not given"}. Message the seller, cancel the order, or report a problem from My orders.`.slice(
        0,
        500,
      ),
      order._id,
    );
  }
}

/**
 * An admin recorded (or corrected) a refund on a delivered order. `order` is the order
 * after the change. The seller also learns how it affects their platform fee.
 */
export async function notifyRefund(
  order: OrderDoc,
  kind: RefundEntryKind,
  amount: number,
  billing: RefundBillingInfo | null,
) {
  const r = ref(order._id);
  const total = order.refunded_amount ?? 0;
  const month = billing ? monthLabel(billing.billing_month) : "";
  const fee =
    !billing || billing.fee_free
      ? "Your earnings use the new amount."
      : billing.invoice
        ? `Your earnings use the new amount; your ${month} platform-fee bill was already issued and isn't changed.`
        : `Your earnings and your ${month} platform fee use the new amount.`;
  if (kind === "refund") {
    await add(
      order.buyer_id,
      "buyer",
      "order_refund",
      "Refund recorded",
      `CampusCart recorded a ৳${amount} refund to you on order ${r}. If you haven't received it, report a problem from My orders.`,
      order._id,
    );
    await add(
      order.seller_user_id,
      "seller",
      "order_refund",
      "Refund recorded",
      `CampusCart recorded a ৳${amount} refund to the buyer on order ${r} (৳${total} in total). ${fee}`,
      order._id,
    );
  } else {
    await add(
      order.buyer_id,
      "buyer",
      "order_refund",
      "Refund record corrected",
      `CampusCart corrected the refunds recorded on order ${r}: ৳${total} refunded to you in total.`,
      order._id,
    );
    await add(
      order.seller_user_id,
      "seller",
      "order_refund",
      "Refund record corrected",
      `CampusCart corrected the refunds on order ${r}: ৳${total} refunded to the buyer in total. ${fee}`,
      order._id,
    );
  }
}

/** A notification that isn't about an order (moderation, complaints, …). */
export async function notifyUser(
  userId: string,
  audience: "buyer" | "seller",
  kind: string,
  title: string,
  body: string,
) {
  await db().notification.create({
    data: notifications.data({
      _id: newId(),
      user_id: userId,
      audience,
      kind,
      title: title.slice(0, 120),
      body: body.slice(0, 500),
      order_id: null,
      read_at: null,
      created_at: new Date(),
    }),
  });
}

/** Same-day delivery asked for, confirmed or declined: tell the other side of the order. */
export async function notifySameDay(
  order: OrderDoc,
  to: "buyer" | "seller",
  action: "request" | "confirm" | "decline",
) {
  const userId = to === "buyer" ? order.buyer_id : order.seller_user_id;
  const who = to === "buyer" ? "The seller" : "The buyer";
  const text = {
    request: [
      "Same-day delivery requested",
      `${who} asked for same-day delivery of order ${ref(order._id)}. Confirm or decline it on the order.`,
    ],
    confirm: [
      "Same-day delivery confirmed",
      `${who} confirmed same-day delivery of order ${ref(order._id)}.`,
    ],
    decline: [
      "Same-day delivery declined",
      `${who} declined same-day delivery of order ${ref(order._id)}. Normal delivery applies.`,
    ],
  }[action];
  await add(userId, to, `same_day_${action}`, text[0]!, text[1]!, order._id);
}
