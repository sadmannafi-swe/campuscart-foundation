import { Router } from "express";
import { z } from "zod";
import {
  COMPLAINT_GROUPS,
  COMPLAINT_STATUSES,
  COMPLAINT_TARGETS,
  type ComplaintGroup,
  type AdminComplaintDetail,
  type AdminComplaintList,
  type AdminComplaintRow,
  type ComplaintStatus,
} from "../../shared/types";
import { logAdmin } from "../lib/adminAudit";
import {
  COMPLAINT_HISTORY_LIMIT,
  isDeletedReporter,
  notifyReporter,
  openKey,
  openOnTarget,
  type ComplaintUpdate,
} from "../lib/complaints";
import type { Prisma } from "../generated/prisma/client";
import {
  complaints as complaintRows,
  db,
  isUniqueViolation,
  withTx,
  type ComplaintDoc,
  type ComplaintHistoryDoc,
} from "../lib/db";
import { HttpError, me, notFound, parse, requireStaff, uuid } from "../lib/http";
import { escapeLike, publicOwners } from "../lib/modules";

/**
 * The admin complaint queue. Open → In review → Resolved / Dismissed (with a note the
 * reporter sees); closed complaints can be reopened. Internal notes stay with admins.
 * Every change is in the complaint's own history and the admin audit log.
 */
export const adminComplaintsRouter = Router();
adminComplaintsRouter.use(requireStaff);

export const COMPLAINTS_PAGE_SIZE = 25;
const ACTIVE: ComplaintStatus[] = ["open", "in_review"];
const DELETED_NAME = "Deleted user";

async function names(ids: string[]): Promise<Map<string, string>> {
  const live = ids.filter((id) => !isDeletedReporter(id));
  const owners = await publicOwners(live);
  return new Map(ids.map((id) => [id, owners.get(id)?.name ?? DELETED_NAME]));
}

async function storeNames(ids: Array<string | null>): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => !!id))];
  if (unique.length === 0) return new Map();
  const stores = await db().store.findMany({
    where: { id: { in: unique } },
    select: { id: true, name: true },
  });
  return new Map(stores.map((s) => [s.id, s.name]));
}

function toRow(
  c: ComplaintDoc,
  stores: Map<string, string>,
  people: Map<string, string>,
): AdminComplaintRow {
  return {
    id: c._id,
    target_type: c.target_type,
    target_id: c.target_id,
    target_label: c.target_label,
    store_id: c.store_id,
    store_name: c.store_id ? (stores.get(c.store_id) ?? null) : null,
    category: c.category,
    status: c.status,
    reporter_name: people.get(c.reporter_id) ?? DELETED_NAME,
    reporter_role: c.reporter_role ?? (c.target_type === "feedback" ? "user" : "buyer"),
    created_at: c.created_at.toISOString(),
    updated_at: c.updated_at.toISOString(),
  };
}

const STORE_STATE: Record<string, string> = {
  approved: "Store is open in the marketplace",
  pending: "Store is waiting for approval",
  rejected: "Store application was rejected",
  suspended: "Store is unpublished",
};
const PAYMENT_STATE: Record<string, string> = {
  cod: "cash on delivery",
  pending_verification: "online payment waiting for verification",
  verified: "online payment verified",
  rejected: "online payment rejected",
};

/** Where the reported record stands now, in words, for the admin. */
async function targetState(c: ComplaintDoc): Promise<string> {
  if (c.target_type === "product") {
    const p = await db().product.findUnique({
      where: { id: c.target_id },
      select: { moderation: true, is_active: true, store_id: true },
    });
    if (!p) return "Product was deleted by the seller";
    if (p.moderation === "hidden") return "Product is hidden by an admin";
    if (!p.is_active) return "Product is turned off by the seller";
    const store = await storeStatus(p.store_id);
    return store?.status === "approved"
      ? "Product is live in the marketplace"
      : "Product isn't public: its store is not open";
  }
  if (c.target_type === "feedback") return "Feedback about CampusCart";
  if (c.target_type === "store") {
    const s = await storeStatus(c.target_id);
    return s ? (STORE_STATE[s.status] ?? s.status) : "Store no longer exists";
  }
  const o = await db().order.findUnique({
    where: { id: c.target_id },
    select: { status: true, subtotal: true, payment: true, refunded_amount: true },
  });
  if (!o) return "Order no longer exists";
  if (c.target_type === "buyer") {
    const banned = c.subject_user_id
      ? await db().user.findUnique({ where: { id: c.subject_user_id }, select: { banned: true } })
      : null;
    return `Reported by the seller of this order (${o.status})${banned?.banned ? " · buyer is banned" : ""}`;
  }
  const status = o.status.charAt(0).toUpperCase() + o.status.slice(1);
  const paymentStatus = (o.payment as { status?: string } | null)?.status;
  const pay = PAYMENT_STATE[paymentStatus ?? "cod"] ?? "cash on delivery";
  const refundedAmount = o.refunded_amount == null ? 0 : Number(o.refunded_amount);
  const refunded = refundedAmount ? ` · ৳${refundedAmount} refunded` : "";
  return `Order ${status.toLowerCase()} · ৳${Number(o.subtotal)} · ${pay}${refunded}`;
}

const storeStatus = (id: string) =>
  db().store.findUnique({ where: { id }, select: { status: true } });

async function detail(c: ComplaintDoc): Promise<AdminComplaintDetail> {
  const actorIds = [
    c.reporter_id,
    ...c.history.map((h) => h.actor_id),
    ...(c.subject_user_id ? [c.subject_user_id] : []),
  ];
  const [people, stores, state, openHere, reporterTotal, reporter] = await Promise.all([
    names(actorIds),
    storeNames([c.store_id]),
    targetState(c),
    openOnTarget(c.target_type, c.target_id),
    db().complaint.count({ where: { reporter_id: c.reporter_id } }),
    isDeletedReporter(c.reporter_id)
      ? null
      : db().user.findUnique({ where: { id: c.reporter_id }, select: { email: true } }),
  ]);
  return {
    ...toRow(c, stores, people),
    description: c.description,
    resolution_note: c.resolution_note,
    reporter_id: c.reporter_id,
    reporter_email: reporter?.email ? reporter.email : null,
    target_state: state,
    other_open_on_target: openHere - (ACTIVE.includes(c.status) ? 1 : 0),
    reporter_total: reporterTotal,
    subject_user_id: c.subject_user_id ?? null,
    subject_name: c.subject_user_id ? (people.get(c.subject_user_id) ?? DELETED_NAME) : null,
    history: c.history.map((h) => ({
      action: h.action,
      actor_name: people.get(h.actor_id) ?? DELETED_NAME,
      note: h.note,
      at: h.at.toISOString(),
    })),
  };
}

async function load(id: string): Promise<ComplaintDoc> {
  const c = complaintRows.maybe(await db().complaint.findUnique({ where: { id } }));
  if (!c) throw notFound("Complaint not found");
  return c;
}

/** Queue sizes for the admin console card and the tabs. */
async function statusCounts(): Promise<Record<ComplaintStatus, number>> {
  const counts = Object.fromEntries(COMPLAINT_STATUSES.map((s) => [s, 0])) as Record<
    ComplaintStatus,
    number
  >;
  const rows = await db().complaint.groupBy({ by: ["status"], _count: { _all: true } });
  for (const r of rows) if (r.status in counts) counts[r.status as ComplaintStatus] = r._count._all;
  return counts;
}

/** Open + in-review complaints in each of the four report categories. */
async function groupCounts(): Promise<Record<ComplaintGroup, number>> {
  const rows = await db().complaint.groupBy({
    by: ["target_type"],
    where: { status: { in: ACTIVE } },
    _count: { _all: true },
  });
  const byType = new Map<string, number>(rows.map((r) => [r.target_type, r._count._all]));
  return Object.fromEntries(
    (Object.keys(COMPLAINT_GROUPS) as ComplaintGroup[]).map((g) => [
      g,
      COMPLAINT_GROUPS[g].reduce((n, t) => n + (byType.get(t) ?? 0), 0),
    ]),
  ) as Record<ComplaintGroup, number>;
}

adminComplaintsRouter.get("/summary", async (_req, res) => {
  res.set("cache-control", "no-store").json(await statusCounts());
});

/**
 * GET /api/admin/complaints?status=&type=&q=&page= — open and in-review complaints oldest
 * first (a queue), closed ones newest first.
 */
adminComplaintsRouter.get("/", async (req, res) => {
  const query = parse(
    z.object({
      status: z.enum(COMPLAINT_STATUSES).optional(),
      type: z.enum(COMPLAINT_TARGETS).optional(),
      group: z
        .enum(Object.keys(COMPLAINT_GROUPS) as [ComplaintGroup, ...ComplaintGroup[]])
        .optional(),
      q: z.string().trim().max(100).optional(),
      page: z.coerce.number().int().min(1).max(10_000).default(1),
    }),
    req.query,
  );
  const and: Prisma.ComplaintWhereInput[] = [];
  if (query.status) and.push({ status: query.status });
  if (query.type) and.push({ target_type: query.type });
  if (query.group) and.push({ target_type: { in: [...COMPLAINT_GROUPS[query.group]] } });
  if (query.q) {
    and.push({
      OR: [
        { target_label: { contains: escapeLike(query.q), mode: "insensitive" } },
        { id: query.q },
        { target_id: query.q },
      ],
    });
  }
  const filter: Prisma.ComplaintWhereInput = and.length ? { AND: and } : {};
  const oldestFirst = !!query.status && ACTIVE.includes(query.status);
  const [docs, total, counts, group_counts] = await Promise.all([
    db()
      .complaint.findMany({
        where: filter,
        orderBy: [{ created_at: oldestFirst ? "asc" : "desc" }, { id: "asc" }],
        skip: (query.page - 1) * COMPLAINTS_PAGE_SIZE,
        take: COMPLAINTS_PAGE_SIZE,
      })
      .then(complaintRows.docs),
    db().complaint.count({ where: filter }),
    statusCounts(),
    groupCounts(),
  ]);
  const [stores, people] = await Promise.all([
    storeNames(docs.map((c) => c.store_id)),
    names(docs.map((c) => c.reporter_id)),
  ]);
  const out: AdminComplaintList = {
    complaints: docs.map((c) => toRow(c, stores, people)),
    total,
    page: query.page,
    page_size: COMPLAINTS_PAGE_SIZE,
    counts,
    group_counts,
  };
  res.set("cache-control", "no-store").json(out);
});

adminComplaintsRouter.get("/:id", async (req, res) => {
  const c = await load(parse(uuid, req.params["id"]));
  res.set("cache-control", "no-store").json(await detail(c));
});

/**
 * Move a complaint: start the review (optional internal note), resolve or dismiss it with
 * a note the reporter sees, or reopen a closed one by moving it back to in review.
 */
adminComplaintsRouter.post("/:id/status", async (req, res) => {
  const id = parse(uuid, req.params["id"]);
  const body = parse(
    z.discriminatedUnion("status", [
      z.object({ status: z.literal("in_review"), note: z.string().trim().max(1000).optional() }),
      z.object({ status: z.literal("resolved"), note: z.string().trim().min(5).max(1000) }),
      z.object({ status: z.literal("dismissed"), note: z.string().trim().min(5).max(1000) }),
    ]),
    req.body,
  );
  const current = await load(id);
  const adminId = me(req).id;
  const now = new Date();
  const note = body.note ? body.note : null;

  let update: ComplaintUpdate;
  let change: Partial<ComplaintDoc>;
  if (body.status === "in_review") {
    if (current.status === "in_review") return res.json(await detail(current));
    update = current.status === "open" ? "in_review" : "reopened";
    change = {
      status: "in_review",
      updated_at: now,
      ...(update === "reopened"
        ? {
            closed_at: null,
            resolution_note: null,
            open_key: openKey(current.reporter_id, current.target_type, current.target_id),
          }
        : {}),
    };
  } else {
    if (!ACTIVE.includes(current.status))
      throw new HttpError(409, "This complaint is already closed. Reopen it first to change it.");
    update = body.status;
    change = { status: body.status, resolution_note: note, closed_at: now, updated_at: now };
  }
  const entry: ComplaintHistoryDoc = { action: update, actor_id: adminId, note, at: now };

  let updated: ComplaintDoc | null;
  try {
    // Only from the state we just read: two admins acting at once can't both win.
    updated = await withTx(async (tx) => {
      const row = complaintRows.maybe(await tx.complaint.findUnique({ where: { id } }));
      if (!row || row.status !== current.status) return null;
      return complaintRows.doc(
        await tx.complaint.update({
          where: { id },
          data: {
            ...complaintRows.patch({ ...change, history: [...row.history, entry] }),
            // Closing frees the reporter to file a new complaint about the same thing.
            ...(update === "resolved" || update === "dismissed" ? { open_key: null } : {}),
          },
        }),
      );
    });
  } catch (err) {
    if (isUniqueViolation(err))
      throw new HttpError(
        409,
        "The reporter has a newer open complaint about the same thing. Handle that one instead.",
      );
    throw err;
  }
  if (!updated)
    throw new HttpError(409, "This complaint was just changed by someone else. Reload it.");

  await notifyReporter(
    updated,
    update,
    update === "resolved" || update === "dismissed" ? note : null,
  );
  await logAdmin(req, `complaint_${update}`, "complaint", id, note);
  return res.json(await detail(updated));
});

/** An internal note: admins only, the reporter is not notified and never sees it. */
adminComplaintsRouter.post("/:id/notes", async (req, res) => {
  const id = parse(uuid, req.params["id"]);
  const { note } = parse(z.object({ note: z.string().trim().min(2).max(1000) }), req.body);
  const entry: ComplaintHistoryDoc = { action: "note", actor_id: me(req).id, note, at: new Date() };
  const r = await withTx(async (tx) => {
    const row = complaintRows.maybe(await tx.complaint.findUnique({ where: { id } }));
    if (!row || row.history.length >= COMPLAINT_HISTORY_LIMIT) return null;
    return complaintRows.doc(
      await tx.complaint.update({
        where: { id },
        data: complaintRows.patch({ history: [...row.history, entry] }),
      }),
    );
  });
  if (!r) {
    await load(id); // 404 when it doesn't exist
    throw new HttpError(409, "This complaint has too many notes. Resolve or dismiss it instead.");
  }
  await logAdmin(req, "complaint_note", "complaint", id, note);
  res.json(await detail(r));
});
