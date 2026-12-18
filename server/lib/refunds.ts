/**
 * Refunds on delivered orders, recorded by admins once the seller has paid the buyer
 * back (CampusCart never holds the money). `refunded_amount` on the order is what the
 * rest of the app uses: sales, seller earnings and fee-eligible sales all subtract it.
 *
 * A platform-fee bill is frozen when it is issued, so a refund recorded afterwards
 * never changes it; admins see which case applies and settle an issued bill by hand.
 */
import {
  isFeeFreeMonth,
  normalizeOrderStatus,
  type InvoiceStatus,
  type AdminOrderRefunds,
  type RefundBillingInfo,
} from "../../shared/types";
import { feeDateOf, monthKeyOf, netSales } from "./billing";
import { db, num, type OrderDoc } from "./db";
import { publicOwners } from "./modules";

/** Entries kept per order: a cap on document growth, far above any real use. */
export const REFUND_ENTRY_LIMIT = 20;

/** The fee month a delivered order counts in, and the bill issued for it (if any). */
export async function refundBillingInfo(o: OrderDoc): Promise<RefundBillingInfo | null> {
  if (o.status !== "delivered") return null;
  const key = monthKeyOf(feeDateOf(o));
  if (isFeeFreeMonth(key)) return { billing_month: key, fee_free: true, invoice: null };
  const invoice = await db().platformInvoice.findUnique({
    where: { store_id_billing_month: { store_id: o.store_id, billing_month: key } },
    select: { fee: true, eligible_sales: true, status: true },
  });
  return {
    billing_month: key,
    fee_free: false,
    invoice: invoice
      ? {
          fee: num(invoice.fee),
          eligible_sales: num(invoice.eligible_sales),
          status: invoice.status as InvoiceStatus,
        }
      : null,
  };
}

/** The admin view of an order's refunds: totals, history with names, billing effect. */
export async function refundsView(o: OrderDoc): Promise<AdminOrderRefunds> {
  const entries = o.refunds ?? [];
  const [people, store, billing] = await Promise.all([
    publicOwners([...new Set(entries.map((e) => e.actor_id))]),
    db().store.findUnique({ where: { id: o.store_id }, select: { name: true } }),
    refundBillingInfo(o),
  ]);
  return {
    order_id: o._id,
    store_name: store?.name ?? null,
    customer_name: o.customer_name,
    status: normalizeOrderStatus(o.status),
    subtotal: o.subtotal,
    refunded_amount: o.refunded_amount ?? 0,
    refundable: netSales(o),
    delivered_at: o.delivered_at?.toISOString() ?? null,
    refunds: entries.map((e) => ({
      id: e.id,
      kind: e.kind,
      amount: e.amount,
      note: e.note,
      actor_name: people.get(e.actor_id)?.name ?? "Admin",
      at: e.at.toISOString(),
    })),
    billing,
  };
}
