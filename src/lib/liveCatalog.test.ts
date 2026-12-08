import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import type { PublicProduct } from "@shared/types";
import { liveProductFromApi, loadLiveProduct, loadLiveStore } from "@/lib/liveCatalog";
import { discountPercent } from "@/lib/format";
import {
  currentMarketplace,
  DEFAULT_MARKETPLACE,
  liveMarketplaces,
  marketplaceName,
} from "@/lib/marketplace";

const row = (over: Partial<PublicProduct> = {}): PublicProduct => ({
  id: "11111111-2222-4333-8444-555555555555",
  store_id: "s1",
  university_slug: "diu",
  name: "Desk Lamp",
  category: "hostel",
  price: 500,
  original_price: null,
  condition: "new",
  description: "",
  images: [],
  in_stock: true,
  is_active: true,
  featured_university_slug: null,
  created_at: "2020-01-01T00:00:00.000Z",
  updated_at: "2020-01-01T00:00:00.000Z",
  store_name: "Store",
  seller_id: "sel",
  rating: 0,
  review_count: 0,
  ...over,
});

describe("live listings → product cards", () => {
  it("shows a discount only for a valid original price", () => {
    const offer = liveProductFromApi(row({ original_price: 800 }));
    expect(offer.originalPrice).toBe(800);
    expect(offer.tags).toContain("offer");
    expect(discountPercent(offer.price, offer.originalPrice)).toBe(38);

    for (const original of [null, undefined, 500, 400]) {
      const p = liveProductFromApi(
        original === undefined ? row() : row({ original_price: original }),
      );
      expect(p.originalPrice).toBeUndefined();
      expect(p.tags).not.toContain("offer");
      expect(discountPercent(p.price, p.originalPrice)).toBeNull();
    }
  });

  it("keeps the listing's university", () => {
    expect(liveProductFromApi(row({ university_slug: "nsu" })).universitySlug).toBe("nsu");
  });
});

describe("marketplace selection", () => {
  it("defaults to DIU and only allows live campuses", () => {
    expect(DEFAULT_MARKETPLACE).toBe("diu");
    expect(liveMarketplaces()).toEqual(["diu"]);
    expect(marketplaceName("diu")).toBe("DIU");
    // Outside a browser (no storage) the loaders use the default too.
    expect(currentMarketplace()).toBe("diu");
  });
});

describe("page loaders", () => {
  /** A stand-in API: path (without the query string) → [status, body]. */
  function serve(routes: Record<string, [number, unknown]>) {
    const fetch = vi.fn(async (url: string) => {
      const [status, body] = routes[url.split("?")[0]!] ?? [404, { error: "Not found" }];
      return new Response(JSON.stringify(body), { status });
    });
    vi.stubGlobal("fetch", fetch);
    return fetch;
  }
  // As in the app, but failing at once instead of after a retry.
  const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
  afterEach(() => vi.unstubAllGlobals());

  const listing = row();
  const slug = liveProductFromApi(listing).slug;

  it("loads a listing once: the page then reads it from the cache", async () => {
    const fetch = serve({ [`/api/products/by-slug/${slug}`]: [200, listing] });
    const qc = client();
    const product = await loadLiveProduct(qc, slug);
    expect(product?.name).toBe("Desk Lamp");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]![0]).toBe(`/api/products/by-slug/${slug}?university=diu`);
    expect(await loadLiveProduct(qc, slug)).toEqual(product);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("tells an unavailable listing (404) from one that failed to load", async () => {
    serve({});
    expect(await loadLiveProduct(client(), slug)).toBeNull();
    serve({ [`/api/products/by-slug/${slug}`]: [503, { error: "Down" }] });
    expect(await loadLiveProduct(client(), slug)).toBeUndefined();
  });

  it("loads a store and starts its first page of listings alongside", async () => {
    const id = "22222222-2222-4333-8444-555555555555";
    const summary = { id, name: "Lamps", university_slug: "diu" };
    const fetch = serve({
      [`/api/stores/${id}`]: [200, summary],
      "/api/catalog": [200, { items: [], total: 0, page: 1, limit: 24, has_more: false }],
    });
    expect(await loadLiveStore(client(), id)).toEqual(summary);
    expect(fetch.mock.calls.map((c) => c[0])).toEqual(
      expect.arrayContaining([
        `/api/stores/${id}?university=diu`,
        `/api/catalog?university=diu&stores=${id}`,
      ]),
    );
    serve({});
    expect(await loadLiveStore(client(), id)).toBeNull();
    serve({ [`/api/stores/${id}`]: [500, { error: "Down" }] });
    expect(await loadLiveStore(client(), id)).toBeUndefined();
  });
});
