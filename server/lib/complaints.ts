import type {
  ComplaintAction,
  ComplaintStatus,
  ComplaintTarget,
  MyComplaint,
} from "../../shared/types";
import { col, type ComplaintDoc } from "./db";
import { notifyUser } from "./notify";

/** Most complaints one account can file in 24 hours (on top of the per-hour write limit). */
export const COMPLAINTS_PER_DAY = 10;
/** History entries a complaint can hold; internal notes stop being accepted after this. */
export const COMPLAINT_HISTORY_LIMIT = 100;

export const openKey = (reporterId: string, type: ComplaintTarget, targetId: string) =>
  `${reporterId}:${type}:${targetId}`;

/** The order number buyers and sellers see (same as the app's `shortOrderId`). */
export const shortOrderId = (id: string) => `#${id.slice(0, 8).toUpperCase()}`;

/** "your complaint about …" in notification sentences. */
function about(c: Pick<ComplaintDoc, "target_type" | "target_label">) {
  if (c.target_type === "product") return `“${c.target_label}”`;
  if (c.target_type === "store") return `the store “${c.target_label}”`;
  if (c.target_type === "buyer") return `the buyer (${c.target_label})`;
  if (c.target_type === "feedback") return "your feedback";
  // "Order #ABCD1234 from …" reads as "order #ABCD1234 from …" mid-sentence.
  return c.target_label.replace(/^Order\b/, "order");
}

/** Deleted accounts' complaints carry a `deleted-…` tag instead of a user id. */
export const isDeletedReporter = (id: string) => id.startsWith("deleted-");

const STATUS_AFTER: Partial<Record<ComplaintAction, ComplaintStatus>> = {
  created: "open",
  in_review: "in_review",
  reopened: "in_review",
  resolved: "resolved",
  dismissed: "dismissed",
};

/** The reporter's view: no internal notes, no admin names. */
export function toMyComplaint(c: ComplaintDoc): MyComplaint {
  const timeline: MyComplaint["timeline"] = [];
  for (const h of c.history) {
    const status = STATUS_AFTER[h.action];
    if (status) timeline.push({ status, at: h.at.toISOString() });
  }
  return {
    id: c._id,
    target_type: c.target_type,
    target_id: c.target_id,
    target_label: c.target_label,
    category: c.category,
    description: c.description,
    status: c.status,
    resolution_note: c.resolution_note,
    timeline,
    created_at: c.created_at.toISOString(),
    updated_at: c.updated_at.toISOString(),
  };
}

export type ComplaintUpdate = Exclude<ComplaintAction, "created" | "note">;

const UPDATES: Record<
  ComplaintUpdate,
  (subject: string, note: string | null) => { title: string; body: string }
> = {
  in_review: (subject) => ({
    title: "We're reviewing your complaint",
    body: `CampusCart is looking into your complaint about ${subject}. We'll let you know the outcome.`,
  }),
  reopened: (subject) => ({
    title: "Your complaint was reopened",
    body: `CampusCart is taking another look at your complaint about ${subject}.`,
  }),
  resolved: (subject, note) => ({
    title: "Your complaint was resolved",
    body: `Your complaint about ${subject}: ${note ?? ""}`,
  }),
  dismissed: (subject, note) => ({
    title: "Your complaint was closed",
    body: `Your complaint about ${subject}: ${note ?? ""}`,
  }),
};

/**
 * Tell the reporter their complaint moved. `note` is the resolution note the reporter
 * sees; internal notes are never passed here.
 */
export async function notifyReporter(
  c: ComplaintDoc,
  update: ComplaintUpdate,
  resolutionNote: string | null,
) {
  if (isDeletedReporter(c.reporter_id)) return;
  const { title, body } = UPDATES[update](about(c), resolutionNote);
  await notifyUser(c.reporter_id, "buyer", `complaint_${update}`, title, body);
}

/** Open complaints about one product, store or order (for the admin view). */
export const openOnTarget = (type: ComplaintTarget, id: string) =>
  col.complaints().countDocuments({
    target_type: type,
    target_id: id,
    status: { $in: ["open", "in_review"] },
  });
