import { Router } from "express";
import { z } from "zod";
import { SOCIAL_LINKS_MAX, SOCIAL_PLATFORMS } from "../../shared/siteContact";
import {
  REPORT_TARGETS,
  type AdminApplication,
  type AdminModuleRow,
  type AdminOrder,
  type AdminReport,
  type Moderation,
  type ReportTarget,
  type StoreOrderSummary,
} from "../../shared/types";
import { universityBySlug } from "../../shared/universities";
import {
  DEFAULT_POPULAR_SEARCHES,
  POPULAR_SEARCH_MAX,
  validatePopularSearches,
} from "../../shared/popularSearches";
import {
  assertOwnImageUrl,
  signedPrivateUrl,
  signUpload,
  withinUploadLimit,
} from "../lib/cloudinary";
import { col, toApi, type EventDoc } from "../lib/db";
import {
  badRequest,
  me,
  newId,
  notFound,
  parse,
  requireAdmin,
  requireStaff,
  requireStaffAnyProfile,
  staffProfileRequired,
} from "../lib/http";
import { adminAnalytics } from "../lib/analytics";
import { ANALYTICS_RANGES } from "../../shared/analytics";
import { marketplaceProducts } from "../lib/catalog";
import { orderToApi } from "./orders";
import { publicOwners } from "../lib/modules";
import { getTarget, moduleCollection } from "../lib/targets";
import { audit, money, netSales } from "../lib/billing";
import { configStatus, dbStatus } from "../lib/health";
import { logAdmin } from "../lib/adminAudit";
import { loadMarketplaceContact, saveMarketplaceContact } from "../lib/siteContact";
import { NOT_HIDDEN } from "../lib/productVisibility";

/**
 * GET /api/admin/access, on its own router: it answers before the administrative
 * profile is completed, so the console can show the mandatory profile form instead of
 * a dead end. Everything else under /api/admin needs the completed profile.
 */
export const adminAccessRouter = Router();
adminAccessRouter.use(requireStaffAnyProfile);
adminAccessRouter.get("/", async (req, res) => {
  res.set("cache-control", "no-store").json({
    isAdmin: true,
    role: req.staffRole ?? "admin",
    profile_required: await staffProfileRequired(me(req).id),
  });
});

export const adminRouter = Router();
adminRouter.use(requireStaff);

/** The latest admin actions, newest first. */
adminRouter.get("/audit", requireAdmin, async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query["limit"]) || 100, 1), 500);
  const rows = await col.adminAudit().find().sort({ created_at: -1 }).limit(limit).toArray();
  res.json(rows.map((r) => toApi(r)));
});

/** Platform-wide analytics: aggregates only (Admins and Moderators, as documented). */
adminRouter.get("/analytics", async (req, res) => {
  const range = parse(z.enum(ANALYTICS_RANGES), String(req.query["range"] ?? "30d"));
  res.json(await adminAnalytics(range));
});

/** Database and integration status as yes/no flags (never values). */
adminRouter.get("/health", requireAdmin, async (_req, res) => {
  const db = await dbStatus();
  res.set("cache-control", "no-store").json({ ok: db === "ok", db, ...configStatus() });
});

adminRouter.get("/applications", async (req, res) => {
  // Student IDs are private to the owner and Admins: Moderators review stores without them.
  const showIds = req.staffRole === "admin";
  const stores = await col.stores().find().sort({ created_at: -1 }).limit(1000).toArray();
  const sellerIds = [...new Set(stores.map((s) => s.seller_id))];
  const [sellers, identities] = await Promise.all([
    col
      .sellers()
      .find({ _id: { $in: sellerIds } })
      .toArray(),
    col
      .sellerIdentities()
      .find({ _id: { $in: sellerIds } })
      .toArray(),
  ]);
  const out: AdminApplication[] = stores.map((store) => {
    const seller = sellers.find((s) => s._id === store.seller_id);
    const identity = identities.find((i) => i._id === store.seller_id);
    return {
      store: toApi(store),
      seller: seller ? toApi(seller) : null,
      studentId: showIds ? (identity?.student_id ?? null) : null,
      hasStudentIdImage: showIds && Boolean(identity?.student_id_image),
      logoUrl: store.logo_path,
      universityName: universityBySlug(store.university_slug)?.name ?? null,
    } as AdminApplication;
  });
  res.json(out);
});

/**
 * One applicant's student ID photo, signed when an admin asks to see it (and
 * logged), instead of a signed link for every applicant in the list.
 */
adminRouter.get("/applications/:storeId/student-id-photo", requireAdmin, async (req, res) => {
  const store = await col.stores().findOne({ _id: String(req.params["storeId"] ?? "") });
  if (!store) throw notFound("Store not found");
  const identity = await col.sellerIdentities().findOne({ _id: store.seller_id });
  const url = signedPrivateUrl(identity?.student_id_image ?? null);
  if (!url) throw notFound("No student ID photo was submitted");
  await logAdmin(req, "view_student_id_photo", "store", store._id);
  res.set("cache-control", "no-store").json({ url });
});

adminRouter.post("/stores/:id/status", async (req, res) => {
  const body = parse(
    z.object({
      status: z.enum(["pending", "approved", "rejected", "suspended"]),
      reason: z.string().trim().max(300).nullable().optional(),
    }),
    req.body,
  );
  const store = await col.stores().findOneAndUpdate(
    { _id: req.params["id"] },
    {
      $set: {
        status: body.status,
        rejection_reason: body.status === "rejected" ? (body.reason ?? null) : null,
        approved_at: body.status === "approved" ? new Date() : null,
        updated_at: new Date(),
        // Unpublished/rejected stores can't stay featured.
        ...(body.status === "approved" ? {} : { featured_university_slug: null }),
      },
      // An admin's decision replaces any automatic unpaid-fee suspension.
      $unset: { fee_suspension: "" },
    },
    { returnDocument: "before" },
  );
  if (!store) throw notFound("Store not found");
  if (store.status !== body.status)
    await audit({
      actor_id: me(req).id,
      store_id: store._id,
      target_type: "store",
      target_id: store._id,
      action: "manual_store_status",
      previous_status: store.status,
      new_status: body.status,
      note: body.reason ?? null,
    });
  await col
    .sellers()
    .updateOne({ _id: store.seller_id }, { $set: { status: body.status, updated_at: new Date() } });
  res.json({ ok: true });
});

adminRouter.get("/orders", async (req, res) => {
  const orders = await col.orders().find().sort({ created_at: -1 }).limit(2000).toArray();
  // Moderators see orders for store oversight, but not payment records: wallet
  // numbers, TrxIDs and sender numbers are for Admins (Order Payments) only.
  const moderator = req.staffRole !== "admin";
  const list: AdminOrder[] = orders.map((o) => {
    const { order_items, ...order } = orderToApi(o);
    if (moderator && order.payment)
      order.payment = { method: order.payment.method, status: order.payment.status } as never;
    return { order, items: order_items };
  });
  const summaries: Record<string, StoreOrderSummary> = {};
  for (const { order } of list) {
    const s = (summaries[order.store_id] ??= {
      total: 0,
      confirmed: 0,
      delivered: 0,
      cancelled: 0,
      deliveredSales: 0,
    });
    s.total += 1;
    s[order.status] += 1;
    // Product amounts after any recorded refund, like earnings and platform fees.
    if (order.status === "delivered") s.deliveredSales = money(s.deliveredSales + netSales(order));
  }
  res.json({ orders: list, summaries });
});

adminRouter.get("/featurable-products", async (_req, res) => {
  const stores = await col
    .stores()
    .find({ status: "approved" }, { projection: { _id: 1 } })
    .toArray();
  const products = await col
    .products()
    .find({ is_active: true, ...NOT_HIDDEN, store_id: { $in: stores.map((s) => s._id) } })
    .sort({ created_at: -1 })
    .limit(2000)
    .toArray();
  res.json(
    products.map((p) => ({
      id: p._id,
      name: p.name,
      price: p.price,
      store_id: p.store_id,
      university_slug: p.university_slug,
      featured_university_slug: p.featured_university_slug,
    })),
  );
});

adminRouter.post("/feature", async (req, res) => {
  const body = parse(
    z.object({
      kind: z.enum(["store", "product"]),
      id: z.string().uuid(),
      universitySlug: z.string().nullable(),
    }),
    req.body,
  );
  if (body.universitySlug && !universityBySlug(body.universitySlug))
    throw badRequest("Unknown university");
  if (body.kind === "store") {
    if (
      body.universitySlug &&
      !(await col.stores().findOne({ _id: body.id, status: "approved" }))
    ) {
      throw badRequest("Only approved stores and products can be featured.");
    }
    await col
      .stores()
      .updateOne({ _id: body.id }, { $set: { featured_university_slug: body.universitySlug } });
  } else {
    const product = await col.products().findOne({ _id: body.id, is_active: true, ...NOT_HIDDEN });
    const ok =
      product && (await col.stores().findOne({ _id: product.store_id, status: "approved" }));
    if (body.universitySlug && !ok)
      throw badRequest("Only approved stores and products can be featured.");
    await col
      .products()
      .updateOne({ _id: body.id }, { $set: { featured_university_slug: body.universitySlug } });
  }
  await logAdmin(
    req,
    body.universitySlug ? "feature" : "unfeature",
    body.kind,
    body.id,
    body.universitySlug,
  );
  res.json({ ok: true });
});

// ---- Campus modules: Pre-Owned, Blood Donation, BashaLagbe --------------------
// Kept apart from store/product management. Admins can hide (unpublish) or delete
// records and review reports; they never edit what the owner wrote.

const moduleKind = z.enum(REPORT_TARGETS);

function rowFor(kind: ReportTarget, d: Record<string, unknown>) {
  const s = (k: string) => String(d[k] ?? "");
  switch (kind) {
    case "preowned":
      return {
        title: s("title"),
        subtitle: `৳${s("price")} · ${s("location")}`,
        status: s("status"),
      };
    case "blood_request":
      return {
        title: `${s("blood_group")} needed at ${s("hospital_name")}`,
        subtitle: s("hospital_location"),
        status: s("status"),
      };
    case "donor":
      return {
        title: `${s("name")} (${s("blood_group")})`,
        subtitle: s("location"),
        status: s("availability"),
      };
    case "basha":
      return {
        title: s("title"),
        subtitle: `৳${s("rent")}/month · ${s("area")}`,
        status: s("status"),
      };
  }
}

adminRouter.get("/modules/:kind", async (req, res) => {
  const kind = parse(moduleKind, req.params["kind"]);
  const docs = (await moduleCollection(kind)
    .find({})
    .sort({ created_at: -1 })
    .limit(1000)
    .toArray()) as unknown as Array<Record<string, unknown> & { _id: string; owner_id: string }>;
  const [owners, reportCounts] = await Promise.all([
    publicOwners(docs.map((d) => d.owner_id)),
    col
      .reports()
      .aggregate<{ _id: string; n: number }>([
        { $match: { target_type: kind, status: "open" } },
        { $group: { _id: "$target_id", n: { $sum: 1 } } },
      ])
      .toArray(),
  ]);
  const counts = new Map(reportCounts.map((r) => [r._id, r.n]));
  const rows: AdminModuleRow[] = docs.map((d) => ({
    id: d._id,
    ...rowFor(kind, d),
    moderation: d["moderation"] as Moderation,
    owner_id: d.owner_id,
    owner_name: owners.get(d.owner_id)?.name ?? "CampusCart student",
    university_slug: String(d["university_slug"] ?? ""),
    open_reports: counts.get(d._id) ?? 0,
    created_at: (d["created_at"] as Date).toISOString(),
  }));
  res.json(rows);
});

adminRouter.post("/modules/:kind/:id/moderation", async (req, res) => {
  const kind = parse(moduleKind, req.params["kind"]);
  const { moderation } = parse(z.object({ moderation: z.enum(["visible", "hidden"]) }), req.body);
  const r = await moduleCollection(kind).updateOne(
    { _id: req.params["id"] } as never,
    { $set: { moderation, updated_at: new Date() } } as never,
  );
  if (r.matchedCount === 0) throw notFound("Record not found");
  await logAdmin(
    req,
    `module_${moderation === "hidden" ? "hide" : "show"}`,
    kind,
    req.params["id"]!,
  );
  res.json({ ok: true });
});

adminRouter.delete("/modules/:kind/:id", async (req, res) => {
  const kind = parse(moduleKind, req.params["kind"]);
  const id = req.params["id"]!;
  const r = await moduleCollection(kind).deleteOne({ _id: id } as never);
  if (r.deletedCount === 0) throw notFound("Record not found");
  await col
    .reports()
    .updateMany(
      { target_type: kind, target_id: id, status: "open" },
      { $set: { status: "reviewed", reviewed_at: new Date() } },
    );
  await logAdmin(req, "module_delete", kind, id);
  res.json({ ok: true });
});

adminRouter.get("/reports", async (req, res) => {
  const status = req.query["status"];
  const filter: Record<string, unknown> = {};
  if (status === "open" || status === "reviewed" || status === "dismissed")
    filter["status"] = status;
  const reports = await col.reports().find(filter).sort({ created_at: -1 }).limit(1000).toArray();
  const reporters = await publicOwners(reports.map((r) => r.reporter_id));
  const out: AdminReport[] = await Promise.all(
    reports.map(async (r) => {
      const target = await getTarget(r.target_type, r.target_id);
      return {
        id: r._id,
        target_type: r.target_type,
        target_id: r.target_id,
        target_title: target?.title ?? null,
        target_moderation: target?.moderation ?? null,
        reporter_id: r.reporter_id,
        reporter_name: reporters.get(r.reporter_id)?.name ?? "CampusCart student",
        reason: r.reason,
        details: r.details,
        status: r.status,
        created_at: r.created_at.toISOString(),
      };
    }),
  );
  res.json(out);
});

adminRouter.patch("/reports/:id", async (req, res) => {
  const { status } = parse(
    z.object({ status: z.enum(["open", "reviewed", "dismissed"]) }),
    req.body,
  );
  const r = await col
    .reports()
    .updateOne(
      { _id: req.params["id"] },
      { $set: { status, reviewed_at: status === "open" ? null : new Date() } },
    );
  if (r.matchedCount === 0) throw notFound("Report not found");
  await logAdmin(req, `report_${status}`, "report", req.params["id"]!);
  res.json({ ok: true });
});

// ---- Homepage events -------------------------------------------------------------
// An event is a banner + a list of EXISTING products (by id) shown on a university's
// homepage. At most one event per university is active; activating one turns the
// others off. Admin-only (this router requires an admin).

const eventToApi = (e: EventDoc) => {
  const { created_by: _by, ...rest } = e;
  return toApi(rest);
};

/** Banner uploads go to the admin's own Cloudinary folder (campuscart/event/<id>). */
adminRouter.post("/uploads/sign-event", (req, res) => {
  res.json(signUpload("event", me(req).id));
});

adminRouter.get("/events", async (_req, res) => {
  const list = await col.events().find({}).sort({ is_active: -1, updated_at: -1 }).toArray();
  res.json(list.map(eventToApi));
});

const eventBody = z.object({
  university_slug: z.string().trim().min(2).max(40),
  title: z.string().trim().min(3).max(100),
  description: z.string().trim().max(500).default(""),
  banner_url: z.string().trim().max(500),
  product_ids: z.array(z.string().uuid()).max(60).default([]),
  is_active: z.boolean().default(false),
});

/** Every id must be a live listing of an approved store in that marketplace. */
async function checkEventProducts(university: string, ids: string[]): Promise<string[]> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return [];
  const found = await marketplaceProducts(university, { _id: { $in: unique } });
  const ok = new Set(found.map((p) => p.id));
  if (unique.some((id) => !ok.has(id)))
    throw badRequest("Some selected products aren't available in this marketplace any more.");
  return unique;
}

async function deactivateOthers(university: string, keepId: string) {
  await col
    .events()
    .updateMany(
      { university_slug: university, is_active: true, _id: { $ne: keepId } },
      { $set: { is_active: false, updated_at: new Date() } },
    );
}

adminRouter.post("/events", async (req, res) => {
  const body = parse(eventBody, req.body);
  if (!universityBySlug(body.university_slug)) throw badRequest("Unknown university");
  const now = new Date();
  const doc: EventDoc = {
    _id: newId(),
    university_slug: body.university_slug,
    title: body.title,
    description: body.description,
    banner_url: await withinUploadLimit(assertOwnImageUrl(body.banner_url, "event", me(req).id)),
    product_ids: await checkEventProducts(body.university_slug, body.product_ids),
    is_active: body.is_active,
    created_by: me(req).id,
    created_at: now,
    updated_at: now,
  };
  await col.events().insertOne(doc);
  if (doc.is_active) await deactivateOthers(doc.university_slug, doc._id);
  await logAdmin(req, "event_create", "event", doc._id, doc.title);
  res.status(201).json(eventToApi(doc));
});

adminRouter.patch("/events/:id", async (req, res) => {
  const existing = await col.events().findOne({ _id: req.params["id"] });
  if (!existing) throw notFound("Event not found");
  const body = parse(eventBody.partial(), req.body);
  const university = body.university_slug ?? existing.university_slug;
  if (!universityBySlug(university)) throw badRequest("Unknown university");
  const set: Partial<EventDoc> = { updated_at: new Date(), university_slug: university };
  if (body.title !== undefined) set.title = body.title;
  if (body.description !== undefined) set.description = body.description;
  // a new banner must be this admin's own upload; keeping the current one is always fine
  if (body.banner_url !== undefined && body.banner_url !== existing.banner_url)
    set.banner_url = await withinUploadLimit(
      assertOwnImageUrl(body.banner_url, "event", me(req).id),
    );
  if (body.product_ids !== undefined)
    set.product_ids = await checkEventProducts(university, body.product_ids);
  if (body.is_active !== undefined) set.is_active = body.is_active;
  await col.events().updateOne({ _id: existing._id }, { $set: set });
  const updated = (await col.events().findOne({ _id: existing._id }))!;
  if (updated.is_active) await deactivateOthers(updated.university_slug, updated._id);
  await logAdmin(req, "event_update", "event", updated._id, Object.keys(body).join(","));
  res.json(eventToApi(updated));
});

adminRouter.delete("/events/:id", async (req, res) => {
  const r = await col.events().deleteOne({ _id: req.params["id"] });
  if (r.deletedCount === 0) throw notFound("Event not found");
  await logAdmin(req, "event_delete", "event", req.params["id"]!);
  res.json({ ok: true });
});

// ---- Marketplace contact & social settings ------------------------------------------
// Admins and Moderators (requireStaff on this router). The public site reads the saved
// values from /api/contact on every page view, so a change shows without a deploy.

adminRouter.get("/contact-settings", async (_req, res) => {
  res.set("cache-control", "no-store").json(await loadMarketplaceContact());
});

adminRouter.put("/contact-settings", async (req, res) => {
  const body = parse(
    z.object({
      support_phone: z.string().max(40).default(""),
      emergency_phone: z.string().max(40).default(""),
      whatsapp: z.string().max(40).default(""),
      support_email: z.string().max(200).default(""),
      social: z
        .array(
          z.object({
            id: z.string().max(40).optional(),
            platform: z.enum(SOCIAL_PLATFORMS),
            label: z
              .string()
              .max(200)
              .nullish()
              .transform((v) => v ?? ""),
            url: z.string().max(400),
            active: z.boolean(),
          }),
        )
        .max(SOCIAL_LINKS_MAX * 2),
    }),
    req.body,
  );
  const saved = await saveMarketplaceContact(body, me(req).id);
  await logAdmin(
    req,
    "contact_settings_update",
    "site_config",
    "marketplace_contact",
    `phones/email updated; ${saved.social.length} social account(s), ${saved.social.filter((s) => s.active).length} active`,
  );
  res.json(saved);
});

// ---- Popular searches ------------------------------------------------------------
// One list for the search box and homepage. The admin saves the whole list at once
// (add / edit / remove / reorder); empty or duplicate terms are refused.

// Admins only (Moderators get 403).
adminRouter.get("/popular-searches", requireAdmin, async (_req, res) => {
  const doc = await col.siteConfig().findOne({ _id: "popular_searches" });
  res.json({ terms: doc?.terms ?? DEFAULT_POPULAR_SEARCHES });
});

adminRouter.put("/popular-searches", requireAdmin, async (req, res) => {
  const body = parse(
    z.object({ terms: z.array(z.string().max(200)).max(POPULAR_SEARCH_MAX * 2) }),
    req.body,
  );
  const v = validatePopularSearches(body.terms);
  if (!v.ok) throw badRequest(v.error);
  await col
    .siteConfig()
    .updateOne(
      { _id: "popular_searches" },
      { $set: { terms: v.terms, updated_at: new Date(), updated_by: me(req).id } },
      { upsert: true },
    );
  await logAdmin(
    req,
    "popular_searches_update",
    "site_config",
    "popular_searches",
    v.terms.join(", ").slice(0, 300),
  );
  res.json({ terms: v.terms });
});
