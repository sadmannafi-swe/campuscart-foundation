import { Router, type Request, type Response } from "express";
import { productSlug } from "../../shared/catalog";
import {
  bashaSeo,
  preownedSeo,
  productSeo,
  storeSeo,
  UNAVAILABLE_LISTING_SEO,
  UNAVAILABLE_PRODUCT_SEO,
  UNAVAILABLE_STORE_SEO,
  withPageSeo,
  type PageSeo,
} from "../../shared/seo";
import { withPageData, type PageData } from "../../shared/pageData";
import { DEFAULT_MARKETPLACE } from "../../shared/site";
import { BASHA_TYPE_LABELS, preownedCategoryLabel } from "../../shared/types";
import { storeCategoryLabel } from "../../shared/universities";
import { variantPrice } from "../../shared/variants";
import { productBySlug } from "../lib/catalog";
import { basha as bashaRows, db, preowned as preownedRows, stores as storeRows } from "../lib/db";
import { spaShell } from "../lib/spaShell";
import { storeSummaries } from "./public";

/**
 * The HTML of public listing and store pages, with each page's own title, description,
 * canonical address, social tags and structured data already in <head>, and the right
 * status: 404 for a listing or store that isn't public. Search engines and link previews
 * read it without running the app; the app then starts as on any other page and renders
 * the same tags (shared/seo.ts). scripts/routes.mjs sends these addresses here.
 *
 * Only what the public pages show goes in: no owner ids, phone numbers, e-mails or
 * student IDs. The response is the same for everyone (no session is read), so the CDN
 * keeps it for a few minutes.
 */
export const seoPagesRouter = Router();

/** Found pages: 5 minutes at the CDN, then served stale for a day while it refreshes. */
export const SEO_PAGE_CACHE = "public, max-age=0, s-maxage=300, stale-while-revalidate=86400";
/** Missing pages: a minute, so a listing that comes back shows up soon. */
export const SEO_MISSING_CACHE = "public, max-age=0, s-maxage=60";

/** UUIDs, as every listing and store id is. */
const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function send(res: Response, status: number, seo: PageSeo, data?: PageData) {
  const html = withPageSeo(spaShell(), seo);
  res
    .status(status)
    .set("cache-control", status === 200 ? SEO_PAGE_CACHE : SEO_MISSING_CACHE)
    .type("html")
    .send(data ? withPageData(html, data) : html);
}

/**
 * A page whose details could not be loaded (the database is down): the plain app, which
 * shows the page as usual once it runs. Never a 404, and not kept by the CDN.
 */
function sendPlain(res: Response) {
  res.status(200).set("cache-control", "no-store").type("html").send(spaShell());
}

function page(load: (req: Request, res: Response) => Promise<void>) {
  return async (req: Request, res: Response) => {
    try {
      await load(req, res);
    } catch (err) {
      console.error("seo page", req.path, err);
      if (!res.headersSent) sendPlain(res);
    }
  };
}

seoPagesRouter.get(
  "/products/:slug",
  page(async (req, res) => {
    const slug = String(req.params["slug"]);
    const p = await productBySlug(DEFAULT_MARKETPLACE, slug);
    if (!p) return send(res, 404, UNAVAILABLE_PRODUCT_SEO);
    const current = productSlug(p.name, p.id);
    // A renamed listing: its old address moves to the new one.
    if (current !== slug) return res.redirect(308, `/products/${current}`);
    const variants = p.variant_options?.length ? (p.variants ?? []) : [];
    send(
      res,
      200,
      productSeo({
        name: p.name,
        slug: current,
        description: p.description,
        prices: variants.length ? variants.map((v) => variantPrice(p.price, v)) : [p.price],
        inStock: p.in_stock,
        condition: p.condition,
        categorySlug: p.category,
        categoryOther: p.category_other ?? null,
        storeName: p.store_name,
        storeId: p.store_id,
        universitySlug: p.university_slug,
        images: p.images,
        rating: p.rating,
        reviewCount: p.review_count,
      }),
      // The listing itself, exactly as GET /api/products/by-slug returns it to anyone, so
      // the page draws without waiting for that request.
      { kind: "product", university: DEFAULT_MARKETPLACE, slug: current, at: Date.now(), data: p },
    );
  }),
);

seoPagesRouter.get(
  "/stores/:id",
  page(async (req, res) => {
    const id = String(req.params["id"]);
    const store = ID_RE.test(id)
      ? storeRows.maybe(
          await db().store.findFirst({
            where: { id, status: "approved", university_slug: DEFAULT_MARKETPLACE },
          }),
        )
      : null;
    if (!store) return send(res, 404, UNAVAILABLE_STORE_SEO);
    const [s] = await storeSummaries([store], DEFAULT_MARKETPLACE);
    send(
      res,
      200,
      storeSeo({
        id: store._id,
        name: store.name,
        description: store.description,
        categoryLabel: storeCategoryLabel(store),
        universitySlug: store.university_slug,
        logo: store.logo_path,
        productCount: s?.product_count ?? 0,
      }),
    );
  }),
);

seoPagesRouter.get(
  "/preowned/:id",
  page(async (req, res) => {
    const id = String(req.params["id"]);
    const doc = ID_RE.test(id)
      ? preownedRows.maybe(await db().preOwnedListing.findUnique({ where: { id } }))
      : null;
    if (!doc || doc.moderation !== "visible") return send(res, 404, UNAVAILABLE_LISTING_SEO);
    send(
      res,
      200,
      preownedSeo({
        id: doc._id,
        title: doc.title,
        description: doc.description,
        price: doc.price,
        condition: doc.condition,
        categoryLabel: preownedCategoryLabel(doc),
        images: doc.images,
        location: doc.location,
        sold: doc.status !== "available",
        universitySlug: doc.university_slug,
      }),
    );
  }),
);

seoPagesRouter.get(
  "/basha/:id",
  page(async (req, res) => {
    const id = String(req.params["id"]);
    const doc = ID_RE.test(id)
      ? bashaRows.maybe(await db().bashaListing.findUnique({ where: { id } }))
      : null;
    if (!doc || doc.moderation !== "visible") return send(res, 404, UNAVAILABLE_LISTING_SEO);
    send(
      res,
      200,
      bashaSeo({
        id: doc._id,
        title: doc.title,
        typeLabel: BASHA_TYPE_LABELS[doc.type] ?? "Room",
        rent: doc.rent,
        area: doc.area,
        description: doc.description,
        images: doc.images,
        available: doc.status === "available",
        universitySlug: doc.university_slug,
      }),
    );
  }),
);
