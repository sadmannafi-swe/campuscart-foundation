/**
 * Self-service account deletion (POST /api/me/delete → Better Auth's deleteUser,
 * which verifies the password or a fresh sign-in, then calls `beforeDelete`).
 *
 * Refused while the account still has obligations:
 *  - an admin role (another admin removes it first);
 *  - a seller account/store (stores have orders, fees and payouts: support closes them);
 *  - orders in progress as a buyer.
 *
 * Deleted: the user, sessions and sign-in methods (Better Auth), notifications,
 * store follows, campus posts (pre-owned, blood requests, donor profile, BashaLagbe)
 * and the sign-in attempt counter.
 * Anonymised: review author names, the buyer name in chats, report and complaint
 * authorship (complaint text stays for the admins).
 * Kept unchanged: completed orders (the seller's sales and fee records) and chat
 * messages (the other person's conversation too).
 */
import { db } from "./db";

export const DELETED_USER_NAME = "Deleted user";

export async function accountDeletionBlocker(userId: string): Promise<string | null> {
  const user = await db().user.findUnique({ where: { id: userId }, select: { role: true } });
  if (user?.role === "admin")
    return "Admin accounts can't be deleted here. Resign from your Admin role first (Admin console → Administrative Roles).";
  if (user?.role === "moderator")
    return "Moderator accounts can't be deleted here. Resign from your Moderator role first.";
  if (await db().seller.findFirst({ where: { user_id: userId }, select: { id: true } }))
    return "This account has a seller store. Contact CampusCart support to close the store before deleting your account.";
  const open = await db().order.findFirst({
    where: { buyer_id: userId, status: { notIn: ["delivered", "cancelled"] } },
    select: { id: true },
  });
  if (open)
    return "You have orders in progress. You can delete your account once they're delivered or cancelled.";
  return null;
}

/** Removes or anonymises everything the account owns outside Better Auth's tables. */
export async function scrubUserData(userId: string, email: string): Promise<void> {
  // One tag per deleted account keeps the reports' unique (reporter, target) index valid.
  const reporterTag = `deleted-${crypto.randomUUID()}`;
  const p = db();
  await p.$transaction([
    p.notification.deleteMany({ where: { user_id: userId } }),
    p.storeFollow.deleteMany({ where: { user_id: userId } }),
    p.preOwnedListing.deleteMany({ where: { owner_id: userId } }),
    p.bloodRequest.deleteMany({ where: { owner_id: userId } }),
    p.donorProfile.deleteMany({ where: { owner_id: userId } }),
    p.bashaListing.deleteMany({ where: { owner_id: userId } }),
    p.review.updateMany({ where: { buyer_id: userId }, data: { author_name: "" } }),
    p.conversation.updateMany({
      where: { buyer_id: userId },
      data: { buyer_name: DELETED_USER_NAME },
    }),
    p.report.updateMany({ where: { reporter_id: userId }, data: { reporter_id: reporterTag } }),
    // Complaints stay for the admins (they concern a seller), but no longer point at the
    // account. The open-complaint lock embeds the user id, so it goes too.
    p.complaint.updateMany({
      where: { reporter_id: userId },
      data: { reporter_id: reporterTag, open_key: null },
    }),
    p.authAttempt.deleteMany({ where: { id: email.trim().toLowerCase() } }),
  ]);
}
