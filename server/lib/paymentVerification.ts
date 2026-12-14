/**
 * Order payment verification: the seller checks a buyer's bKash/Nagad payment in their
 * own wallet and marks it Verified or Rejected. Every change goes through
 * `decidePayment`, a single compare-and-set on the order, so a payment can only be
 * decided once and nothing else on the order is touched. Admins can read every record
 * and add review notes, but never decide for the seller.
 */
import type { Filter } from "mongodb";
import {
  VERIFICATION_STATUSES,
  type PaymentHistoryEntry,
  type PaymentVerificationDetail,
  type PaymentVerificationItem,
  type VerificationStatus,
} from "../../shared/paymentVerification";
import { WALLETS, type Wallet } from "../../shared/sellerPayments";
import { normalizeOrderStatus } from "../../shared/types";
import { signedPrivateUrl } from "./cloudinary";
import { col, type OrderDoc, type PaymentHistoryDoc } from "./db";
import { HttpError } from "./http";
import { userKey } from "./modules";
import { notifyPaymentDecision } from "./notify";

/** Orders the buyer chose to pay online (cash-on-delivery orders never appear). */
export const ONLINE_PAYMENT: Filter<OrderDoc> = {
  "payment.method": { $in: [...WALLETS] },
  "payment.status": { $in: [...VERIFICATION_STATUSES] },
};

export const orderRef = (id: string) => `#${id.slice(0, 8).toUpperCase()}`;
const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);

export function verificationItem(o: OrderDoc, storeName: string): PaymentVerificationItem {
  const p = o.payment!;
  return {
    order_id: o._id,
    order_ref: orderRef(o._id),
    order_date: o.created_at.toISOString(),
    order_status: normalizeOrderStatus(o.status),
    store_id: o.store_id,
    store_name: storeName,
    buyer_name: o.customer_name,
    buyer_phone: o.customer_phone,
    method: p.method as Wallet,
    amount: p.amount ?? o.total,
    base_amount: p.base_amount ?? o.total,
    cashout_charge: p.cashout_charge ?? 0,
    trx_id: p.trx_id ?? "",
    payer_number: p.payer_number ?? null,
    receiver_number: p.account_number ?? null,
    account_type: p.account_type ?? null,
    has_proof: !!p.proof_id,
    status: p.status as VerificationStatus,
    submitted_at: iso(p.submitted_at ?? o.created_at),
    verified_at: iso(p.verified_at),
    rejected_at: iso(p.rejected_at),
    rejection_reason: p.rejection_reason ?? null,
    items: o.items.map((i) => ({
      name: i.variant_label ? `${i.product_name} (${i.variant_label})` : i.product_name,
      quantity: i.quantity,
      line_total: i.line_total,
    })),
  };
}

/** Display names for user ids (missing accounts are left out). */
export async function userNames(ids: Iterable<string>): Promise<Map<string, string>> {
  const list = [...new Set([...ids].filter(Boolean))];
  if (list.length === 0) return new Map();
  const users = await col
    .users()
    .find({ _id: { $in: list.map(userKey) } } as never, { projection: { name: 1 } })
    .toArray();
  return new Map(users.map((u) => [String(u["_id"]), String(u["name"] ?? "")]));
}

/** The payment's history; older orders get their "submitted" step from the order. */
export function historyOf(o: OrderDoc): PaymentHistoryDoc[] {
  const p = o.payment!;
  const h = [...(p.history ?? [])];
  if (!h.some((e) => e.action === "submitted")) {
    h.unshift({
      action: "submitted",
      actor: "buyer",
      actor_id: o.buyer_id,
      note: null,
      at: p.submitted_at ?? o.created_at,
    });
  }
  return h;
}

export async function verificationDetail(
  o: OrderDoc,
  storeName: string,
): Promise<PaymentVerificationDetail> {
  const history = historyOf(o);
  const names = await userNames(history.map((e) => e.actor_id));
  // the buyer's name on the order is what the seller knows them by
  names.set(o.buyer_id, o.customer_name);
  return {
    ...verificationItem(o, storeName),
    proof_url: signedPrivateUrl(o.payment?.proof_id ?? null, 1600),
    delivery_address: o.delivery_address,
    history: history.map((e): PaymentHistoryEntry => ({
      action: e.action,
      actor: e.actor,
      actor_name: names.get(e.actor_id) ?? null,
      note: e.note,
      at: e.at.toISOString(),
    })),
  };
}

/** How many online payments are in each state, for the tab counts. */
export async function verificationCounts(
  scope: Filter<OrderDoc>,
): Promise<Record<VerificationStatus, number>> {
  const rows = await col
    .orders()
    .aggregate<{
      _id: VerificationStatus;
      n: number;
    }>([
      { $match: { ...scope, ...ONLINE_PAYMENT } },
      { $group: { _id: "$payment.status", n: { $sum: 1 } } },
    ])
    .toArray();
  const out = { pending_verification: 0, verified: 0, rejected: 0 };
  for (const r of rows) out[r._id] = r.n;
  return out;
}

/** Store names by id. */
export async function storeNames(ids: Iterable<string>): Promise<Map<string, string>> {
  const list = [...new Set(ids)];
  if (list.length === 0) return new Map();
  const stores = await col
    .stores()
    .find({ _id: { $in: list } }, { projection: { name: 1 } })
    .toArray();
  return new Map(stores.map((s) => [s._id, s.name]));
}

/**
 * Verify or reject one payment. `owner` limits it to the seller's own orders. Only a
 * payment still waiting can change (compare-and-set), so a double click, a second tab
 * or a race between two people can never decide it twice.
 */
export async function decidePayment(
  orderId: string,
  owner: { sellerUserId: string },
  action: "verify" | "reject",
  reason: string | null,
): Promise<OrderDoc> {
  const now = new Date();
  const entry: PaymentHistoryDoc = {
    action: action === "verify" ? "verified" : "rejected",
    actor: "seller",
    actor_id: owner.sellerUserId,
    note: action === "reject" ? reason : null,
    at: now,
  };
  const set: Record<string, unknown> =
    action === "verify"
      ? {
          "payment.status": "verified",
          "payment.verified_at": now,
          "payment.verified_by": owner.sellerUserId,
        }
      : {
          "payment.status": "rejected",
          "payment.verified_at": null,
          "payment.rejected_at": now,
          "payment.rejected_by": owner.sellerUserId,
          "payment.rejection_reason": reason,
        };
  const updated = await col.orders().findOneAndUpdate(
    {
      _id: orderId,
      seller_user_id: owner.sellerUserId,
      ...ONLINE_PAYMENT,
      "payment.status": "pending_verification",
    },
    { $set: { ...set, updated_at: now }, $push: { "payment.history": entry } } as never,
    { returnDocument: "after" },
  );
  if (!updated) {
    const exists = await col
      .orders()
      .findOne(
        { _id: orderId, seller_user_id: owner.sellerUserId },
        { projection: { "payment.status": 1 } },
      );
    if (!exists) throw new HttpError(404, "Order not found");
    const st = exists.payment?.status;
    throw new HttpError(
      409,
      st === "verified"
        ? "This payment was already verified"
        : st === "rejected"
          ? "This payment was already rejected"
          : "There is no payment waiting for verification on this order",
    );
  }
  const store = await col.stores().findOne({ _id: updated.store_id }, { projection: { name: 1 } });
  await notifyPaymentDecision(updated, store?.name ?? "The seller", action, reason);
  return updated;
}
