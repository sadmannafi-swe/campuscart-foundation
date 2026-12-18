import { Router } from "express";
import { z } from "zod";
import type { AdminProductList, AdminProductRow, StoreStatus } from "../../shared/types";
import { auditFor, logAdmin } from "../lib/adminAudit";
import type { Prisma } from "../generated/prisma/client";
import { db, PRODUCT_INCLUDE, products as productRows, type ProductDoc } from "../lib/db";
import { escapeLike } from "../lib/modules";
import { NOT_HIDDEN } from "../lib/productVisibility";
import { notFound, parse, requireStaff, uuid } from "../lib/http";
import { notifyUser } from "../lib/notify";

/**
 * Product moderation for admins. Hiding takes a listing out of the marketplace (lists,
 * search, chat, promotions and checkout all skip it) until an admin restores it; the
 * seller can still see and edit it, sees the reason, and is notified either way.
 */
export const adminProductsRouter = Router();
adminProductsRouter.use(requireStaff);

export const PRODUCTS_PAGE_SIZE = 25;

type StoreRef = { name: string; status: StoreStatus };

async function storesFor(ids: string[]): Promise<Map<string, StoreRef>> {
  const stores = await db().store.findMany({
    where: { id: { in: [...new Set(ids)] } },
    select: { id: true, name: true, status: true },
  });
  return new Map(stores.map((s) => [s.id, { name: s.name, status: s.status as StoreStatus }]));
}

function toRow(p: ProductDoc, stores: Map<string, StoreRef>): AdminProductRow {
  const store = stores.get(p.store_id);
  return {
    id: p._id,
    name: p.name,
    price: p.price,
    category: p.category,
    category_other: p.category_other ?? null,
    image: p.images[0] ?? null,
    store_id: p.store_id,
    store_name: store?.name ?? "Unknown store",
    store_status: store?.status ?? "suspended",
    university_slug: p.university_slug,
    is_active: p.is_active,
    in_stock: p.in_stock,
    moderation: p.moderation === "hidden" ? "hidden" : "visible",
    moderation_reason: p.moderation === "hidden" ? (p.moderation_reason ?? null) : null,
    moderated_at: p.moderated_at?.toISOString() ?? null,
    created_at: p.created_at.toISOString(),
  };
}

/** GET /api/admin/products?q=&status=hidden|visible&store=&page= — newest first. */
adminProductsRouter.get("/", async (req, res) => {
  const query = parse(
    z.object({
      q: z.string().trim().max(100).optional(),
      status: z.enum(["hidden", "visible"]).optional(),
      store: uuid.optional(),
      page: z.coerce.number().int().min(1).max(10_000).default(1),
    }),
    req.query,
  );
  const and: Prisma.ProductWhereInput[] = [];
  if (query.q) {
    const like = { contains: escapeLike(query.q), mode: "insensitive" as const };
    const stores = await db().store.findMany({
      where: { name: like },
      select: { id: true },
      take: 200,
    });
    and.push({
      OR: [{ name: like }, { id: query.q }, { store_id: { in: stores.map((s) => s.id) } }],
    });
  }
  if (query.status === "hidden") and.push({ moderation: "hidden" });
  if (query.status === "visible") and.push(NOT_HIDDEN);
  if (query.store) and.push({ store_id: query.store });
  const filter: Prisma.ProductWhereInput = and.length ? { AND: and } : {};

  const [docs, total] = await Promise.all([
    db()
      .product.findMany({
        where: filter,
        include: PRODUCT_INCLUDE,
        orderBy: [{ created_at: "desc" }, { id: "desc" }],
        skip: (query.page - 1) * PRODUCTS_PAGE_SIZE,
        take: PRODUCTS_PAGE_SIZE,
      })
      .then(productRows.docs),
    db().product.count({ where: filter }),
  ]);
  const stores = await storesFor(docs.map((p) => p.store_id));
  const out: AdminProductList = {
    products: docs.map((p) => toRow(p, stores)),
    total,
    page: query.page,
    page_size: PRODUCTS_PAGE_SIZE,
  };
  res.set("cache-control", "no-store").json(out);
});

/** The admin history of one product. */
adminProductsRouter.get("/:id/audit", async (req, res) => {
  const id = parse(uuid, req.params["id"]);
  if (!(await db().product.findUnique({ where: { id }, select: { id: true } })))
    throw notFound("Product not found");
  res.set("cache-control", "no-store").json(await auditFor("product", id));
});

/**
 * Hide (with a reason the seller sees) or restore a product. Repeating the current
 * state changes nothing and sends no second notification.
 */
adminProductsRouter.post("/:id/moderation", async (req, res) => {
  const id = parse(uuid, req.params["id"]);
  const body = parse(
    z.discriminatedUnion("action", [
      z.object({ action: z.literal("hide"), reason: z.string().trim().min(5).max(300) }),
      z.object({ action: z.literal("show") }),
    ]),
    req.body,
  );
  const now = new Date();
  // Only from the other state: repeating the current one changes nothing.
  const changed =
    body.action === "hide"
      ? await db().product.updateMany({
          where: { AND: [{ id }, NOT_HIDDEN] },
          data: {
            moderation: "hidden",
            moderation_reason: body.reason,
            moderated_at: now,
            // A hidden product can't stay featured by an admin.
            featured_university_slug: null,
          },
        })
      : await db().product.updateMany({
          where: { id, moderation: "hidden" },
          data: { moderation: "visible", moderation_reason: null, moderated_at: now },
        });
  const load = async () =>
    productRows.maybe(await db().product.findUnique({ where: { id }, include: PRODUCT_INCLUDE }));
  const updated = changed.count === 1 ? await load() : null;

  if (!updated) {
    // Already in the requested state (or no such product).
    const current = await load();
    if (!current) throw notFound("Product not found");
    return res.json(toRow(current, await storesFor([current.store_id])));
  }

  if (body.action === "hide") {
    await notifyUser(
      updated.user_id,
      "seller",
      "product_hidden",
      "A product was hidden by CampusCart",
      `"${updated.name}" is no longer shown in the marketplace. Reason: ${body.reason}`,
    );
    await logAdmin(req, "product_hide", "product", id, body.reason);
  } else {
    await notifyUser(
      updated.user_id,
      "seller",
      "product_restored",
      "A product is visible again",
      `"${updated.name}" is back in the marketplace.`,
    );
    await logAdmin(req, "product_show", "product", id);
  }
  return res.json(toRow(updated, await storesFor([updated.store_id])));
});
