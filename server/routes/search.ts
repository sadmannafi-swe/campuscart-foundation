import { Router } from "express";
import type { PublicProduct, ScopedSearchResult, SearchMixItem } from "../../shared/types";
import type { PreOwnedDoc } from "../lib/db";
import { marketplaceParam } from "../lib/http";
import { optionalUser, sortParam, strParam } from "../lib/modules";
import { approvedStores, marketplaceProducts, searchMarketplace } from "../lib/catalog";
import { findPreowned, preownedToApi } from "./preowned";

/**
 * Global search with an explicit scope. "marketplace" (the default) reads only the
 * Marketplace products collection; "preowned" reads only Pre-Owned listings; "all"
 * mixes both into one paginated list. Both are ranked by relevance.
 */
export const searchRouter = Router();

/** Results per page of the mixed "all" list. */
export const MIX_PAGE_SIZE = 24;
/** How many of each source are considered for the mixed list. */
const MIX_SOURCE_MAX = 200;

type MixSort = "relevance" | "newest" | "price-asc" | "price-desc";

async function rankedMarketplace(university: string, q: string): Promise<PublicProduct[]> {
  if (!q) return marketplaceProducts(university);
  const hits = await searchMarketplace(university, q, await approvedStores(university));
  if (!hits?.length) return [];
  const top = hits.slice(0, MIX_SOURCE_MAX);
  const rank = new Map(top.map((h, i) => [h.id, i]));
  const found = await marketplaceProducts(university, { _id: { $in: top.map((h) => h.id) } });
  return found.sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
}

searchRouter.get("/search", async (req, res) => {
  const university = marketplaceParam(req.query["university"]);
  const scope = sortParam(req.query["scope"], ["marketplace", "preowned", "all"], "marketplace") as
    "marketplace" | "preowned" | "all";
  const q = strParam(req.query["q"]) ?? "";
  const out: ScopedSearchResult = { scope, marketplace: [], preowned: [] };
  const viewer = await optionalUser(req);

  if (scope === "all") {
    const sort = sortParam(
      req.query["sort"],
      ["relevance", "newest", "price-asc", "price-desc"],
      "relevance",
    ) as MixSort;
    const page = Math.max(1, Math.min(100, Number(req.query["page"]) || 1));
    const [products, docs] = await Promise.all([
      rankedMarketplace(university, q),
      findPreowned(req, university, "newest", MIX_SOURCE_MAX),
    ]);
    type Entry =
      | { kind: "product"; p: PublicProduct; price: number; at: number }
      | { kind: "preowned"; d: PreOwnedDoc; price: number; at: number };
    const a: Entry[] = products.map((p) => ({
      kind: "product",
      p,
      price: p.price,
      at: Date.parse(p.created_at) || 0,
    }));
    const b: Entry[] = docs.map((d) => ({
      kind: "preowned",
      d,
      price: d.price,
      at: d.created_at instanceof Date ? d.created_at.getTime() : 0,
    }));
    let mixed: Entry[] = [];
    if (sort === "relevance") {
      // Each list is already best-first: alternate them so both sources show up top.
      for (let i = 0; i < Math.max(a.length, b.length); i++) {
        if (a[i]) mixed.push(a[i]!);
        if (b[i]) mixed.push(b[i]!);
      }
    } else {
      mixed = [...a, ...b].sort((x, y) =>
        sort === "newest"
          ? y.at - x.at
          : sort === "price-asc"
            ? x.price - y.price
            : y.price - x.price,
      );
    }
    const slice = mixed.slice((page - 1) * MIX_PAGE_SIZE, page * MIX_PAGE_SIZE);
    // Only this page's Pre-Owned listings are converted (owner names etc.).
    const listings = await preownedToApi(
      slice.flatMap((e) => (e.kind === "preowned" ? [e.d] : [])),
      viewer,
    );
    const byId = new Map(listings.map((l) => [l.id, l]));
    out.items = slice.flatMap((e): SearchMixItem[] => {
      if (e.kind === "product") return [{ kind: "product", product: e.p }];
      const listing = byId.get(e.d._id);
      return listing ? [{ kind: "preowned", listing }] : [];
    });
    out.page = page;
    out.total = mixed.length;
    out.has_more = page * MIX_PAGE_SIZE < mixed.length;
    return res.json(out);
  }

  if (scope === "marketplace") out.marketplace = await rankedMarketplace(university, q);
  else {
    const docs = await findPreowned(req, university, "newest", 200);
    out.preowned = await preownedToApi(docs, viewer);
  }
  res.json(out);
});
