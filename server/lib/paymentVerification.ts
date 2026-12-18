/**
 * Order payment verification: the seller checks a buyer's bKash/Nagad payment in their
 * own wallet and marks it Verified or Rejected. Every change goes through
 * `decidePayment`, a single compare-and-set on the order, so a payment can only be
 * decided once and nothing else on the order is touched. Admins can read every record
 * and add review notes, but never decide for the seller.
 */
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
import {
  db,
  ORDER_INCLUDE,
  orders,
  paymentStatusIs,
  Prisma,
  type OrderDoc,
  type PaymentHistoryDoc,
} from "./db";
import { HttpError } from "./http";
import { notifyPaymentDecision } from "./notify";

/** Orders the buyer chose to pay online (cash-on-delivery orders never appear). */
export const ONLINE_PAYMENT: Prisma.OrderWhereInput = {
  AND: [
    { OR: WALLETS.map((m) => ({ payment: { path: ["method"], equals: m } })) },
    { OR: VERIFICATION_STATUSES.map((s) => paymentStatusIs(s)) },
  ],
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
  const users = await db().user.findMany({
    where: { id: { in: list } },
    select: { id: true, name: true },
  });
  return new Map(users.map((u) => [u.id, u.name ?? ""]));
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
  scope: Prisma.OrderWhereInput,
): Promise<Record<VerificationStatus, number>> {
  const counts = await Promise.all(
    VERIFICATION_STATUSES.map((status) =>
      db().order.count({ where: { AND: [scope, ONLINE_PAYMENT, paymentStatusIs(status)] } }),
    ),
  );
  const out = { pending_verification: 0, verified: 0, rejected: 0 };
  VERIFICATION_STATUSES.forEach((status, i) => (out[status] = counts[i]!));
  return out;
}

/** Store names by id. */
export async function storeNames(ids: Iterable<string>): Promise<Map<string, string>> {
  const list = [...new Set(ids)];
  if (list.length === 0) return new Map();
  const stores = await db().store.findMany({
    where: { id: { in: list } },
    select: { id: true, name: true },
  });
  return new Map(stores.map((s) => [s.id, s.name]));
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
      ? { status: "verified", verified_at: now, verified_by: owner.sellerUserId }
      : {
          status: "rejected",
          verified_at: null,
          rejected_at: now,
          rejected_by: owner.sellerUserId,
          rejection_reason: reason,
        };
  // Compare-and-set in one statement: the payment's fields are merged into the JSONB
  // document and the history entry appended, only while it is still waiting.
  const changed = await db().$executeRaw`
    UPDATE orders
    SET payment = (payment || ${JSON.stringify(set)}::jsonb)
                  || jsonb_build_object(
                       'history',
                       COALESCE(payment->'history', '[]'::jsonb) || jsonb_build_array(${JSON.stringify(entry)}::jsonb)
                     ),
        updated_at = ${now}
    WHERE id = ${orderId}
      AND seller_user_id = ${owner.sellerUserId}
      AND payment->>'status' = 'pending_verification'
      AND payment->>'method' IN (${Prisma.join([...WALLETS])})`;
  const updated =
    changed === 1
      ? orders.maybe(
          await db().order.findUnique({ where: { id: orderId }, include: ORDER_INCLUDE }),
        )
      : null;
  if (!updated) {
    const exists = await db().order.findFirst({
      where: { id: orderId, seller_user_id: owner.sellerUserId },
      select: { payment: true },
    });
    if (!exists) throw new HttpError(404, "Order not found");
    const st = (exists.payment as { status?: string } | null)?.status;
    throw new HttpError(
      409,
      st === "verified"
        ? "This payment was already verified"
        : st === "rejected"
          ? "This payment was already rejected"
          : "There is no payment waiting for verification on this order",
    );
  }
  const store = await db().store.findUnique({
    where: { id: updated.store_id },
    select: { name: true },
  });
  await notifyPaymentDecision(updated, store?.name ?? "The seller", action, reason);
  return updated;
}
