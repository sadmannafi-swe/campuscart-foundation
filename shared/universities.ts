/** University marketplaces. Data-driven: add a campus here, no other code change. */
export interface University {
  slug: string;
  name: string;
  short_name: string;
  is_active: boolean;
  /**
   * Open to the public: buyers can shop and sellers can open stores and list there.
   * Only DIU at launch. Other campuses stay configured for later (is_active) but every
   * buyer, seller and listing API refuses them until this is set to true.
   */
  is_open: boolean;
  sort_order: number;
}

export const UNIVERSITIES: University[] = [
  {
    slug: "diu",
    name: "Daffodil International University",
    short_name: "DIU",
    is_active: true,
    is_open: true,
    sort_order: 1,
  },
  {
    slug: "nsu",
    name: "North South University",
    short_name: "NSU",
    is_active: true,
    is_open: false,
    sort_order: 2,
  },
  {
    slug: "brac",
    name: "BRAC University",
    short_name: "BRAC",
    is_active: true,
    is_open: false,
    sort_order: 3,
  },
  {
    slug: "ewu",
    name: "East West University",
    short_name: "EWU",
    is_active: true,
    is_open: false,
    sort_order: 4,
  },
  {
    slug: "du",
    name: "University of Dhaka",
    short_name: "DU",
    is_active: true,
    is_open: false,
    sort_order: 5,
  },
];

export const universityBySlug = (slug: string) => UNIVERSITIES.find((u) => u.slug === slug);

/** A marketplace that is open to the public today (DIU only at launch). */
export const isOpenUniversity = (slug: unknown): slug is string =>
  typeof slug === "string" && UNIVERSITIES.some((u) => u.slug === slug && u.is_open);

/** Zod-friendly check: a known university (open or not yet). */
export const isUniversitySlug = (slug: unknown): slug is string =>
  typeof slug === "string" && UNIVERSITIES.some((u) => u.slug === slug);

export const STORE_CATEGORIES = [
  "Textbooks & Notes",
  "Electronics",
  "Stationery",
  "Campus Fashion",
  "Food & Snacks",
  "Hostel Essentials",
  "Sports & Fitness",
  "Student Services",
  "Home & Living",
  "Others",
] as const;

/** The store category whose name the seller writes themselves (`category_other`). */
export const OTHER_STORE_CATEGORY = "Others";

/** A store's category as people read it: the seller's own name for "Others". */
export const storeCategoryLabel = (s: { category: string; category_other?: string | null }) =>
  (s.category === OTHER_STORE_CATEGORY && s.category_other) || s.category;

export const PRODUCT_CONDITIONS = ["new", "like-new", "used"] as const;
