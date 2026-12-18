import { renderSellerOrderEmail } from "../../shared/email/orderEmail";
import { universityBySlug } from "../../shared/universities";
import { db, emailOutbox, ORDER_INCLUDE, orders, type EmailJobDoc } from "./db";
import { getGmailConfig, sendGmail } from "./gmail";
import { errorMessage } from "./log";
import { siteUrl } from "./mailer";

const MAX_ATTEMPTS = 5;
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

export interface OutboxResult {
  configured: boolean;
  sent: number;
  failed: number;
}

/**
 * Claims the oldest pending job (status → "sending", attempts + 1). The conditional
 * update is the claim: when another invocation took the same job first, it matches
 * nothing and the next one is tried, so a job is never sent twice at once.
 */
async function claimNextJob(orderIds?: string[]): Promise<EmailJobDoc | null> {
  for (;;) {
    const next = await db().emailJob.findFirst({
      where: {
        status: "pending",
        created_at: { gt: new Date(Date.now() - MAX_AGE_MS) },
        ...(orderIds ? { order_id: { in: orderIds } } : {}),
      },
      orderBy: { created_at: "asc" },
    });
    if (!next) return null;
    const lockedAt = new Date();
    const claimed = await db().emailJob.updateMany({
      where: { id: next.id, status: "pending" },
      data: { status: "sending", locked_at: lockedAt, attempts: { increment: 1 } },
    });
    if (claimed.count === 1)
      return emailOutbox.doc({
        ...next,
        status: "sending",
        locked_at: lockedAt,
        attempts: next.attempts + 1,
      });
  }
}

/** Send queued seller order e-mails (optionally only for some orders). */
export async function processEmailOutbox(
  opts: { orderIds?: string[]; limit?: number } = {},
): Promise<OutboxResult> {
  const config = getGmailConfig();
  if (!config) return { configured: false, sent: 0, failed: 0 };

  const outbox = db().emailJob;
  // Release jobs left "sending" by a crashed invocation.
  await outbox.updateMany({
    where: { status: "sending", locked_at: { lt: new Date(Date.now() - 10 * 60 * 1000) } },
    data: { status: "pending", locked_at: null },
  });

  let sent = 0;
  let failed = 0;
  for (let i = 0; i < (opts.limit ?? 20); i++) {
    const job = await claimNextJob(opts.orderIds);
    if (!job) break;
    try {
      const order = orders.maybe(
        await db().order.findUnique({ where: { id: job.order_id }, include: ORDER_INCLUDE }),
      );
      if (!order) throw new Error("Order not found");
      const store = await db().store.findUnique({
        where: { id: order.store_id },
        select: { name: true },
      });
      const email = renderSellerOrderEmail({
        orderId: order._id,
        createdAt: order.created_at.toISOString(),
        storeName: store?.name ?? "your store",
        universityName: universityBySlug(order.university_slug)?.name ?? order.university_slug,
        customerName: order.customer_name,
        customerPhone: order.customer_phone,
        deliveryAddress: order.delivery_address,
        note: order.note,
        total: order.total,
        items: order.items,
        dashboardUrl: `${siteUrl()}/sell/dashboard/orders?order=${order._id}`,
      });
      await sendGmail(config, job.to_email, email);
      await outbox.update({
        where: { id: job._id },
        data: { status: "sent", sent_at: new Date(), last_error: null, locked_at: null },
      });
      sent += 1;
    } catch (err) {
      // Stored on the job and logged: redacted, never a token or address book entry.
      const message = errorMessage(err, 500);
      console.error(`[email_outbox] ${job._id}: ${message}`);
      await outbox.update({
        where: { id: job._id },
        data: {
          status: job.attempts >= MAX_ATTEMPTS ? "failed" : "pending",
          last_error: message,
          locked_at: null,
        },
      });
      failed += 1;
    }
  }
  return { configured: true, sent, failed };
}
