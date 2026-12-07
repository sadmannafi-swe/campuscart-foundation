import { Router } from "express";
import { z } from "zod";
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_TARGETS,
  type ComplaintCategory,
  type ComplaintTarget,
} from "../../shared/types";
import { COMPLAINTS_PER_DAY, openKey, shortOrderId, toMyComplaint } from "../lib/complaints";
import { col, type ComplaintDoc } from "../lib/db";
import { badRequest, HttpError, me, newId, notFound, parse, requireUser, uuid } from "../lib/http";
import { isHiddenProduct } from "../lib/productVisibility";

/**
 * Marketplace complaints: a signed-in user reports a public product or store, or one of
 * their own orders. Only the reporter (here) and admins (/api/admin/complaints) can read
 * them; the seller is never told who complained.
 */
export const complaintsRouter = Router();

const DAY_MS = 24 * 60 * 60 * 1000;

interface ResolvedTarget {
  label: string;
  store_id: string;
  university_slug: string;
}

/** The reported record, if this user may complain about it. */
async function resolveTarget(
  type: ComplaintTarget,
  id: string,
  userId: string,
): Promise<ResolvedTarget> {
  if (type === "order") {
    // Only the order's buyer: anyone else gets the same answer as for a missing order.
    const order = await col
      .orders()
      .findOne({ _id: id, buyer_id: userId }, { projection: { store_id: 1, university_slug: 1 } });
    if (!order) throw notFound("Order not found");
    const store = await col.stores().findOne({ _id: order.store_id }, { projection: { name: 1 } });
    return {
      label: `Order ${shortOrderId(id)}${store ? ` from ${store.name}` : ""}`,
      store_id: order.store_id,
      university_slug: order.university_slug,
    };
  }
  if (type === "store") {
    const store = await col.stores().findOne({ _id: id, status: "approved" });
    if (!store) throw notFound("This store isn't available");
    if (store.user_id === userId) throw badRequest("You can't report your own store.");
    return { label: store.name, store_id: store._id, university_slug: store.university_slug };
  }
  const product = await col.products().findOne({ _id: id, is_active: true });
  const store =
    product && !isHiddenProduct(product)
      ? await col.stores().findOne({ _id: product.store_id, status: "approved" })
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
      target_id: uuid,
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
  const target = await resolveTarget(body.target_type, body.target_id, u.id);

  const today = await col
    .complaints()
    .countDocuments({ reporter_id: u.id, created_at: { $gte: new Date(Date.now() - DAY_MS) } });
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
    target_id: body.target_id,
    target_label: target.label.slice(0, 160),
    store_id: target.store_id,
    reporter_id: u.id,
    category: body.category as ComplaintCategory,
    description: body.description,
    status: "open",
    open_key: openKey(u.id, body.target_type, body.target_id),
    resolution_note: null,
    history: [{ action: "created", actor_id: u.id, note: null, at: now }],
    closed_at: null,
    created_at: now,
    updated_at: now,
  };
  try {
    await col.complaints().insertOne(doc);
  } catch (err) {
    if ((err as { code?: number }).code === 11000)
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
  const list = await col
    .complaints()
    .find({ reporter_id: me(req).id })
    .sort({ created_at: -1 })
    .limit(100)
    .toArray();
  res.set("cache-control", "no-store").json(list.map(toMyComplaint));
});
