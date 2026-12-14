import { Router, type Request } from "express";
import { z } from "zod";
import {
  OTHER_PREOWNED_CATEGORY,
  PREOWNED_CATEGORIES,
  PREOWNED_CONDITIONS,
  PREOWNED_PRICE_TYPES,
  type PreOwnedListing,
} from "../../shared/types";
import { customCategoryName } from "../lib/categories";
import { toProductCategory } from "../../shared/catalog";
import { checkHierarchy, hierarchyWords } from "../../shared/categoryTree";
import { col, toApi, type PreOwnedDoc } from "../lib/db";
import { buildSearchIndex, DESCRIPTION_CHARS, rankListings } from "../lib/search";
import { parseSearch } from "../../shared/search";
import {
  badRequest,
  marketplaceParam,
  me,
  newId,
  notFound,
  parse,
  requireUser,
  type SessionUser,
} from "../lib/http";
import {
  assertOwner,
  isAdmin,
  money,
  numParam,
  optionalUser,
  ownerFields,
  ownImages,
  publicOwners,
  sortParam,
  strParam,
  textMatch,
  universityField,
} from "../lib/modules";

/**
 * Pre-Owned: students sell their own used items without a seller store.
 * Its own collection and routes; nothing here is reachable from /api/products.
 */
export const preownedRouter = Router();

const listingSchema = z.object({
  university_slug: universityField,
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(2000),
  category: z.enum(PREOWNED_CATEGORIES),
  /** The owner's own category name: required when the category is "Other". */
  category_other: z.string().max(100).nullable().optional(),
  /** Home & Living and other categories with subcategories: both are required there. */
  subcategory: z.string().max(60).nullable().optional(),
  item_type: z.string().max(60).nullable().optional(),
  price: money,
  /** "fixed": the price is final; "negotiable": buyers may message to discuss it. */
  price_type: z.enum(PREOWNED_PRICE_TYPES).optional(),
  original_price: money.nullable().optional(),
  condition: z.enum(PREOWNED_CONDITIONS),
  images: z.array(z.string().url()).min(1, "Add at least one photo").max(8),
  location: z.string().trim().min(2).max(80),
});

const LISTED_PREOWNED = PREOWNED_CATEGORIES.filter((c) => c !== OTHER_PREOWNED_CATEGORY);

/**
 * The custom name saved with a listing's category. Choosing "Other" needs one; a listing
 * saved as "Other" before names existed may keep none until its owner adds one.
 */
function preownedCategoryName(
  category: string,
  name: string | null | undefined,
  before?: Pick<PreOwnedDoc, "category" | "category_other">,
): string | null {
  const unnamedBefore =
    before?.category === OTHER_PREOWNED_CATEGORY && !before.category_other && !name?.trim();
  if (category === OTHER_PREOWNED_CATEGORY && unnamedBefore) return null;
  return customCategoryName(category, name, OTHER_PREOWNED_CATEGORY, LISTED_PREOWNED);
}

/** A Pre-Owned category name's main category slug ("Home & Living" → "home-living"). */
const mainSlug = (category: string) => toProductCategory(category) ?? "";

/** The subcategory and item type a listing keeps, checked against its category. */
function preownedHierarchy(category: string, sub: unknown, item: unknown) {
  const check = checkHierarchy(
    mainSlug(category),
    typeof sub === "string" ? sub : null,
    typeof item === "string" ? item : null,
  );
  if ("error" in check) throw badRequest(check.error);
  return check;
}

function checkPrices(price: number, original: number | null | undefined) {
  if (original != null && original <= price)
    throw badRequest("Original price must be higher than the selling price.");
}

export async function preownedToApi(
  docs: PreOwnedDoc[],
  viewer: SessionUser | null,
): Promise<PreOwnedListing[]> {
  const owners = await publicOwners(docs.map((d) => d.owner_id));
  return docs.map((d) => {
    const { sold_at: _s, sold_price, ...rest } = toApi(d);
    const isOwner = !!viewer && viewer.id === d.owner_id;
    return {
      ...rest,
      original_price: d.original_price ?? null,
      subcategory: d.subcategory ?? null,
      item_type: d.item_type ?? null,
      // Listings from before the choice existed were shown without a label: fixed.
      price_type: d.price_type ?? "fixed",
      // The agreed price is between the owner and the buyer: only the owner sees it.
      sold_price: isOwner ? ((sold_price as number | null | undefined) ?? null) : null,
      ...ownerFields(d.owner_id, owners, viewer?.id),
    } as PreOwnedListing;
  });
}

/** Public browse filter, shared with the global search. A search (`q`) is ranked apart. */
export function preownedFilter(req: Request, university: string) {
  const filter: Record<string, unknown> = { university_slug: university, moderation: "visible" };
  const status = req.query["status"];
  if (status === "sold") filter["status"] = "sold";
  else if (status !== "all") filter["status"] = "available";
  const category = strParam(req.query["category"]);
  if (category && (PREOWNED_CATEGORIES as readonly string[]).includes(category))
    filter["category"] = category;
  const sub = strParam(req.query["sub"]);
  if (sub && category) filter["subcategory"] = sub;
  const item = strParam(req.query["item"]);
  if (item && sub && category) filter["item_type"] = item;
  const priceType = strParam(req.query["price_type"]);
  if (priceType === "negotiable") filter["price_type"] = "negotiable";
  if (priceType === "fixed") filter["price_type"] = { $ne: "negotiable" };
  const condition = strParam(req.query["condition"]);
  if (condition && (PREOWNED_CONDITIONS as readonly string[]).includes(condition))
    filter["condition"] = condition;
  const location = strParam(req.query["location"]);
  if (location) filter["location"] = textMatch(location);
  const min = numParam(req.query["min"]);
  const max = numParam(req.query["max"]);
  if (min !== undefined || max !== undefined)
    filter["price"] = {
      ...(min !== undefined && { $gte: min }),
      ...(max !== undefined && { $lte: max }),
    };
  return filter;
}

const sorts = {
  newest: { created_at: -1 },
  price_asc: { price: 1, created_at: -1 },
  price_desc: { price: -1, created_at: -1 },
} as const;
type PreownedSort = keyof typeof sorts;

/** Listings read when ranking a Pre-Owned search (the newest that pass the filters). */
const PREOWNED_SEARCH_CANDIDATES = 2000;

/**
 * Listings for a browse or a search. With a search (`q`), listings that pass the other
 * filters are ranked by title, category and description (partial words and small typos
 * count, server/lib/search.ts); the price sorts still apply to the matches.
 */
export async function findPreowned(
  req: Request,
  university: string,
  sort: PreownedSort,
  limit: number,
): Promise<PreOwnedDoc[]> {
  const filter = preownedFilter(req, university);
  const q = strParam(req.query["q"]);
  if (!q) return col.preowned().find(filter).sort(sorts[sort]).limit(limit).toArray();
  const query = parseSearch(q);
  if (!query) return [];
  const candidates = await col
    .preowned()
    .find(filter, {
      projection: {
        title: 1,
        category: 1,
        category_other: 1,
        subcategory: 1,
        item_type: 1,
        description: { $substrCP: [{ $ifNull: ["$description", ""] }, 0, DESCRIPTION_CHARS] },
        created_at: 1,
      },
    })
    .sort({ created_at: -1 })
    .limit(PREOWNED_SEARCH_CANDIDATES)
    .toArray();
  const hits = rankListings(
    buildSearchIndex(
      candidates.map((d) => ({
        id: d._id,
        name: d.title ?? "",
        category: `${d.category ?? ""} ${d.category_other ?? ""} ${hierarchyWords(
          mainSlug(d.category ?? ""),
          d.subcategory,
          d.item_type,
        )}`,
        description: d.description ?? "",
        storeName: "",
        createdAt: d.created_at instanceof Date ? d.created_at.getTime() : 0,
      })),
    ),
    query,
    limit,
  );
  if (!hits.length) return [];
  const rank = new Map(hits.map((h, i) => [h.id, i]));
  const docs = await col
    .preowned()
    .find({ ...filter, _id: { $in: hits.map((h) => h.id) } })
    .toArray();
  docs.sort((a, b) => rank.get(a._id)! - rank.get(b._id)!);
  if (sort === "price_asc") docs.sort((a, b) => a.price - b.price);
  if (sort === "price_desc") docs.sort((a, b) => b.price - a.price);
  return docs;
}

preownedRouter.get("/preowned", async (req, res) => {
  const university = marketplaceParam(req.query["university"]);
  const sort = sortParam(req.query["sort"], Object.keys(sorts), "newest") as PreownedSort;
  const docs = await findPreowned(req, university, sort, 300);
  res.json(await preownedToApi(docs, await optionalUser(req)));
});

preownedRouter.get("/preowned/mine", requireUser, async (req, res) => {
  const u = me(req);
  const docs = await col.preowned().find({ owner_id: u.id }).sort({ created_at: -1 }).toArray();
  res.json(await preownedToApi(docs, u));
});

preownedRouter.get("/preowned/:id", async (req, res) => {
  const viewer = await optionalUser(req);
  const doc = await col.preowned().findOne({ _id: req.params["id"] });
  const canSeeHidden =
    !!viewer && !!doc && (doc.owner_id === viewer.id || (await isAdmin(viewer.id)));
  if (!doc || (doc.moderation !== "visible" && !canSeeHidden)) throw notFound("Listing not found");
  res.json((await preownedToApi([doc], viewer))[0]);
});

preownedRouter.post("/preowned", requireUser, async (req, res) => {
  const u = me(req);
  const body = parse(listingSchema, req.body);
  checkPrices(body.price, body.original_price);
  const now = new Date();
  const doc: PreOwnedDoc = {
    _id: newId(),
    owner_id: u.id,
    university_slug: body.university_slug,
    title: body.title,
    description: body.description,
    category: body.category,
    category_other: preownedCategoryName(body.category, body.category_other),
    ...preownedHierarchy(body.category, body.subcategory, body.item_type),
    price: body.price,
    price_type: body.price_type ?? "fixed",
    original_price: body.original_price ?? null,
    condition: body.condition,
    images: await ownImages("preowned", u.id, body.images),
    location: body.location,
    status: "available",
    moderation: "visible",
    sold_at: null,
    created_at: now,
    updated_at: now,
  };
  await col.preowned().insertOne(doc);
  res.status(201).json((await preownedToApi([doc], u))[0]);
});

preownedRouter.patch("/preowned/:id", requireUser, async (req, res) => {
  const u = me(req);
  const doc = await col.preowned().findOne({ _id: req.params["id"] });
  assertOwner(doc, u.id, "Listing");
  const body = parse(listingSchema.partial(), req.body);
  checkPrices(
    body.price ?? doc!.price,
    body.original_price === undefined ? doc!.original_price : body.original_price,
  );
  const set: Partial<PreOwnedDoc> = { updated_at: new Date() };
  for (const key of [
    "university_slug",
    "title",
    "description",
    "category",
    "price",
    "condition",
    "location",
    "price_type",
  ] as const) {
    if (body[key] !== undefined) (set as Record<string, unknown>)[key] = body[key];
  }
  if (body.category !== undefined || body.category_other !== undefined)
    set.category_other = preownedCategoryName(
      body.category ?? doc!.category,
      body.category_other !== undefined ? body.category_other : doc!.category_other,
      doc!,
    );
  if (
    body.category !== undefined ||
    body.subcategory !== undefined ||
    body.item_type !== undefined
  ) {
    const h = preownedHierarchy(
      body.category ?? doc!.category,
      body.subcategory !== undefined ? body.subcategory : doc!.subcategory,
      body.item_type !== undefined ? body.item_type : doc!.item_type,
    );
    set.subcategory = h.subcategory;
    set.item_type = h.item_type;
  }
  if (body.original_price !== undefined) set.original_price = body.original_price;
  if (body.images !== undefined) set.images = await ownImages("preowned", u.id, body.images);
  await col.preowned().updateOne({ _id: doc!._id, owner_id: u.id }, { $set: set });
  res.json({ ok: true });
});

/**
 * Available / sold. Marking a listing sold may record the price the owner and buyer
 * agreed: a fixed-price listing sells at its listed price; a negotiable one at the
 * agreed price (never above the listed price). The listed price itself never changes.
 */
preownedRouter.patch("/preowned/:id/status", requireUser, async (req, res) => {
  const u = me(req);
  const body = parse(
    z.object({ status: z.enum(["available", "sold"]), sold_price: money.nullable().optional() }),
    req.body,
  );
  const doc = await col.preowned().findOne({ _id: req.params["id"] });
  assertOwner(doc, u.id, "Listing");
  let soldPrice: number | null = null;
  if (body.status === "sold") {
    const negotiable = doc!.price_type === "negotiable";
    if (!negotiable) {
      if (body.sold_price != null && body.sold_price !== doc!.price)
        throw badRequest("This listing has a fixed price, so it sells at the listed price.");
      soldPrice = doc!.price;
    } else {
      soldPrice = body.sold_price ?? doc!.price;
      if (soldPrice > doc!.price)
        throw badRequest("The agreed price can't be higher than the listed price.");
    }
  }
  await col.preowned().updateOne(
    { _id: doc!._id, owner_id: u.id },
    {
      $set: {
        status: body.status,
        sold_at: body.status === "sold" ? new Date() : null,
        sold_price: soldPrice,
        updated_at: new Date(),
      },
    },
  );
  res.json({ ok: true });
});

preownedRouter.delete("/preowned/:id", requireUser, async (req, res) => {
  const u = me(req);
  const doc = await col.preowned().findOne({ _id: req.params["id"] });
  assertOwner(doc, u.id, "Listing");
  await col.preowned().deleteOne({ _id: doc!._id, owner_id: u.id });
  res.json({ ok: true });
});
