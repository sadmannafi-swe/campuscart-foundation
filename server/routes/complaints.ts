import { Router } from "express";
import { z } from "zod";
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_CATEGORY_LABELS,
  COMPLAINT_TARGETS,
  type ComplaintCategory,
  type ComplaintTarget,
} from "../../shared/types";
import { COMPLAINTS_PER_DAY, openKey, shortOrderId, toMyComplaint } from "../lib/complaints";
import {
  complaints as complaintRows,
  db,
  isUniqueViolation,
  products as productRows,
  PRODUCT_INCLUDE,
  type ComplaintDoc,
} from "../lib/db";
import {
  badRequest,
  HttpError,
  marketplaceParam,
  me,
  newId,
  notFound,
  parse,
  requireUser,
  uuid,
} from "../lib/http";
import { publicOwners } from "../lib/modules";
import { isHiddenProduct } from "../lib/productVisibility";

/**
 * Marketplace complaints: a signed-in user reports a public product or store, or one of
 * their own orders (as its buyer or its seller); a seller reports the buyer of one of
 * their orders; anyone sends CampusCart a complaint, recommendation or feedback. Only the
 * reporter (here) and admins (/api/admin/complaints) can read them; nobody reported is
 * told who reported them.
 */
export const complaintsRouter = Router();

const DAY_MS = 24 * 60 * 60 * 1000;

interface ResolvedTarget {
  label: string;
  store_id: string | null;
  university_slug: string;
  reporter_role?: "buyer" | "seller";
  subject_user_id?: string;
}

/** The reported record, if this user may complain about it. */
async function resolveTarget(
  type: ComplaintTarget,
  id: string,
  userId: string,
): Promise<ResolvedTarget> {
  if (type === "order" || type === "buyer") {
    // Order: its buyer or its seller. Buyer report: the order's seller only. Anyone else
    // gets the same answer as for a missing order.
    const order = await db().order.findFirst({
      where: {
        id,
        ...(type === "buyer"
          ? { seller_user_id: userId }
          : { OR: [{ buyer_id: userId }, { seller_user_id: userId }] }),
      },
      select: { store_id: true, university_slug: true, buyer_id: true, seller_user_id: true },
    });
    if (!order) throw notFound("Order not found");
    const role = order.seller_user_id === userId ? "seller" : "buyer";
    if (type === "buyer") {
      if (order.buyer_id === userId) throw badRequest("You can't report yourself.");
      const buyer = (await publicOwners([order.buyer_id])).get(order.buyer_id);
      return {
        label: `${buyer?.name ?? "Buyer"} · order ${shortOrderId(id)}`,
        store_id: order.store_id,
        university_slug: order.university_slug,
        reporter_role: "seller",
        subject_user_id: order.buyer_id,
      };
    }
    const store = await db().store.findUnique({
      where: { id: order.store_id },
      select: { name: true },
    });
    return {
      label: `Order ${shortOrderId(id)}${store ? ` from ${store.name}` : ""}`,
      store_id: order.store_id,
      university_slug: order.university_slug,
      reporter_role: role,
    };
  }
  if (type === "store") {
    const store = await db().store.findFirst({ where: { id, status: "approved" } });
    if (!store) throw notFound("This store isn't available");
    if (store.user_id === userId) throw badRequest("You can't report your own store.");
    return { label: store.name, store_id: store.id, university_slug: store.university_slug };
  }
  const product = productRows.maybe(
    await db().product.findFirst({ where: { id, is_active: true }, include: PRODUCT_INCLUDE }),
  );
  const store =
    product && !isHiddenProduct(product)
      ? await db().store.findFirst({
          where: { id: product.store_id, status: "approved" },
          select: { id: true },
        })
      : null;
  if (!product || !store) throw notFound("This product isn't available");
  if (product.user_id === userId) throw badRequest("You can't report your own product.");
  return {
    label: product.name,
    store_id: product.store_id,
    university_slug: product.university_slug,
  };
}

/** File a complaint. One open complaint per reporter per product, store or order. */
complaintsRouter.post("/complaints", requireUser, async (req, res) => {
  const u = me(req);
  const body = parse(
    z.object({
      target_type: z.enum(COMPLAINT_TARGETS),
      // Feedback is about CampusCart itself: no target.
      target_id: uuid.optional(),
      university: z.string().max(40).optional(),
      category: z.string().max(40),
      description: z
        .string()
        .trim()
        .min(10, "Please describe the problem in at least 10 characters.")
        .max(1000),
    }),
    req.body,
  );
  const categories: readonly string[] = COMPLAINT_CATEGORIES[body.target_type];
  if (!categories.includes(body.category)) throw badRequest("Choose one of the listed reasons.");
  const feedback = body.target_type === "feedback";
  if (!feedback && !body.target_id) throw badRequest("Choose what you're reporting.");
  // Each piece of feedback is its own record (the daily cap still applies).
  const targetId = feedback ? newId() : body.target_id!;
  const target: ResolvedTarget = feedback
    ? {
        label: `Feedback: ${COMPLAINT_CATEGORY_LABELS[body.category as ComplaintCategory]}`,
        store_id: null,
        university_slug: marketplaceParam(body.university ?? "diu"),
      }
    : await resolveTarget(body.target_type, targetId, u.id);

  const today = await db().complaint.count({
    where: { reporter_id: u.id, created_at: { gte: new Date(Date.now() - DAY_MS) } },
  });
  if (today >= COMPLAINTS_PER_DAY)
    throw new HttpError(
      429,
      "You've sent a lot of complaints today. Please try again tomorrow, or contact CampusCart support.",
    );

  const now = new Date();
  const doc: ComplaintDoc = {
    _id: newId(),
    university_slug: target.university_slug,
    target_type: body.target_type,
    target_id: targetId,
    target_label: target.label.slice(0, 160),
    store_id: target.store_id,
    reporter_id: u.id,
    ...(target.reporter_role ? { reporter_role: target.reporter_role } : {}),
    ...(target.subject_user_id ? { subject_user_id: target.subject_user_id } : {}),
    category: body.category as ComplaintCategory,
    description: body.description,
    status: "open",
    open_key: openKey(u.id, body.target_type, targetId),
    resolution_note: null,
    history: [{ action: "created", actor_id: u.id, note: null, at: now }],
    closed_at: null,
    created_at: now,
    updated_at: now,
  };
  try {
    await db().complaint.create({ data: complaintRows.data(doc) });
  } catch (err) {
    // One open complaint per reporter and target (unique open_key).
    if (isUniqueViolation(err))
      throw new HttpError(
        409,
        "You already have an open complaint about this. We'll update you on that one.",
        "COMPLAINT_ALREADY_OPEN",
      );
    throw err;
  }
  res.status(201).json(toMyComplaint(doc));
});

/** The signed-in user's own complaints, newest first. */
complaintsRouter.get("/complaints", requireUser, async (req, res) => {
  const list = complaintRows.docs(
    await db().complaint.findMany({
      where: { reporter_id: me(req).id },
      orderBy: { created_at: "desc" },
      take: 100,
    }),
  );
  res.set("cache-control", "no-store").json(list.map(toMyComplaint));
});
