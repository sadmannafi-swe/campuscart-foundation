import type { QueryClient } from "@tanstack/react-query";
import {
  BASHA_TYPE_LABELS,
  preownedCategoryLabel,
  type BashaListing,
  type PreOwnedListing,
} from "@shared/types";
import { bashaSeo, preownedSeo, UNAVAILABLE_LISTING_SEO } from "@shared/seo";
import { ApiError } from "@/lib/api";
import { bashaListingQuery, preownedListingQuery } from "@/lib/modules";
import { pageHead, type PageHead } from "@/lib/seo";

// Heads of Pre-Owned and BashaLagbe listings, built in their pages' loaders (this code
// loads with those pages). The API writes the same tags into these pages' HTML
// (server/routes/seoPages.ts).

/** A listing's head, or null when it couldn't be loaded (the page keeps a general title). */
async function load<T>(
  qc: QueryClient,
  query: { queryKey: string[]; queryFn: () => Promise<T>; retry: false },
  head: (listing: T) => PageHead,
): Promise<PageHead | null> {
  try {
    return head(await qc.ensureQueryData(query));
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return pageHead(UNAVAILABLE_LISTING_SEO);
    return null;
  }
}

export const preownedHead = (qc: QueryClient, id: string) =>
  load(qc, preownedListingQuery(id), (l: PreOwnedListing) =>
    pageHead(
      preownedSeo({
        id: l.id,
        title: l.title,
        description: l.description,
        price: l.price,
        condition: l.condition,
        categoryLabel: preownedCategoryLabel(l),
        images: l.images,
        location: l.location,
        sold: l.status !== "available",
        universitySlug: l.university_slug,
      }),
    ),
  );

export const bashaHead = (qc: QueryClient, id: string) =>
  load(qc, bashaListingQuery(id), (l: BashaListing) =>
    pageHead(
      bashaSeo({
        id: l.id,
        title: l.title,
        typeLabel: BASHA_TYPE_LABELS[l.type] ?? "Room",
        rent: l.rent,
        area: l.area,
        description: l.description,
        images: l.images,
        available: l.status === "available",
        universitySlug: l.university_slug,
      }),
    ),
  );
