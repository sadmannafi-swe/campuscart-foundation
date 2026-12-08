import { Router } from "express";
import type { ScopedSearchResult } from "../../shared/types";
import { marketplaceParam } from "../lib/http";
import { optionalUser, sortParam, strParam } from "../lib/modules";
import { approvedStores, marketplaceProducts, searchMarketplace } from "../lib/catalog";
import { findPreowned, preownedToApi } from "./preowned";

/**
 * Global search with an explicit scope. "marketplace" (the default) reads only the
 * Marketplace products collection; "preowned" reads only Pre-Owned listings; "all"
 * returns both, kept in separate, labelled lists. Both are ranked by relevance.
 */
export const searchRouter = Router();

searchRouter.get("/search", async (req, res) => {
  const university = marketplaceParam(req.query["university"]);
  const scope = sortParam(req.query["scope"], ["marketplace", "preowned", "all"], "marketplace") as
    "marketplace" | "preowned" | "all";
  const q = strParam(req.query["q"]) ?? "";
  const out: ScopedSearchResult = { scope, marketplace: [], preowned: [] };
  if (scope !== "preowned") {
    if (!q) out.marketplace = await marketplaceProducts(university);
    else {
      const hits = await searchMarketplace(university, q, await approvedStores(university));
      if (hits?.length) {
        const rank = new Map(hits.map((h, i) => [h.id, i]));
        const found = await marketplaceProducts(university, {
          _id: { $in: hits.map((h) => h.id) },
        });
        out.marketplace = found.sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
      }
    }
  }
  if (scope !== "marketplace") {
    const docs = await findPreowned(req, university, "newest", 200);
    out.preowned = await preownedToApi(docs, await optionalUser(req));
  }
  res.json(out);
});
