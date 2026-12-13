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
import { ObjectId } from "mongodb";
import { col, getDb } from "./db";

export const DELETED_USER_NAME = "Deleted user";

export async function accountDeletionBlocker(userId: string): Promise<string | null> {
  const _id = ObjectId.isValid(userId) ? new ObjectId(userId) : userId;
  const user = await col.users().findOne({ _id } as never, { projection: { role: 1 } });
  if (user?.["role"] === "admin")
    return "Admin accounts can't be deleted here. Resign from your Admin role first (Admin console → Administrative Roles).";
  if (user?.["role"] === "moderator")
    return "Moderator accounts can't be deleted here. Resign from your Moderator role first.";
  if (await col.sellers().findOne({ user_id: userId }, { projection: { _id: 1 } }))
    return "This account has a seller store. Contact CampusCart support to close the store before deleting your account.";
  const open = await col
    .orders()
    .findOne(
      { buyer_id: userId, status: { $nin: ["delivered", "cancelled"] } },
      { projection: { _id: 1 } },
    );
  if (open)
    return "You have orders in progress. You can delete your account once they're delivered or cancelled.";
  return null;
}

/** Removes or anonymises everything the account owns outside Better Auth's tables. */
export async function scrubUserData(userId: string, email: string): Promise<void> {
  // One tag per deleted account keeps the reports' unique (reporter, target) index valid.
  const reporterTag = `deleted-${crypto.randomUUID()}`;
  await Promise.all([
    col.notifications().deleteMany({ user_id: userId }),
    col.storeFollows().deleteMany({ user_id: userId }),
    col.preowned().deleteMany({ owner_id: userId }),
    col.bloodRequests().deleteMany({ owner_id: userId }),
    col.donors().deleteMany({ owner_id: userId }),
    col.basha().deleteMany({ owner_id: userId }),
    col.reviews().updateMany({ buyer_id: userId }, { $set: { author_name: "" } }),
    col
      .conversations()
      .updateMany({ buyer_id: userId }, { $set: { buyer_name: DELETED_USER_NAME } }),
    col.reports().updateMany({ reporter_id: userId }, { $set: { reporter_id: reporterTag } }),
    // Complaints stay for the admins (they concern a seller), but no longer point at the
    // account. The open-complaint lock embeds the user id, so it goes too.
    col
      .complaints()
      .updateMany(
        { reporter_id: userId },
        { $set: { reporter_id: reporterTag }, $unset: { open_key: "" } },
      ),
    getDb()
      .collection("auth_attempts")
      .deleteOne({ _id: email.trim().toLowerCase() } as never),
  ]);
}
