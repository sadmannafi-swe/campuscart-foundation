/**
 * Product variants: one shared model for clothing sizes, volumes (attar/perfume) and
 * any custom option (Color, Material, Storage…). A product with variants lists up to
 * three option dimensions; every combination the seller sells is a variant row with its
 * own price, stock and optional SKU. Products without variants keep working unchanged.
 */

export const VARIANT_KINDS = ["size", "volume", "color", "custom", "weight"] as const;
export type VariantKind = (typeof VARIANT_KINDS)[number];

/** One option dimension, e.g. { name: "Size", kind: "size", values: ["M", "L"] }. */
export interface VariantDimension {
  name: string;
  kind: VariantKind;
  values: string[];
}

/** A sellable combination. `price` null means "same as the product price". */
export interface ProductVariant {
  id: string;
  /** dimension name → chosen value, one entry per dimension */
  options: Record<string, string>;
  price: number | null;
  stock: number;
  sku?: string | null;
  /** Volume products: the numeric amount and unit, stored separately. */
  volume?: { amount: number; unit: string } | null;
  /** Cotton-weight products: the cotton in kilograms this variant's price is for. */
  weight?: { kg: number } | null;
}

export interface SizeChartColumn {
  label: string;
  unit: string;
}
export interface SizeChart {
  columns: SizeChartColumn[];
  rows: { size: string; values: string[] }[];
}

export const MAX_DIMENSIONS = 3;
export const MAX_VALUES = 30;
export const MAX_VARIANTS = 200;
export const MAX_STOCK = 100_000;

export const STANDARD_SIZES = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"] as const;
export const VOLUME_UNITS = ["ml", "l", "g"] as const;
export const CUSTOM_VARIANT_SUGGESTIONS = [
  "Color",
  "Material",
  "Weight",
  "Capacity",
  "Storage",
  "Model",
  "Pack Size",
] as const;

interface DimensionTemplate {
  name: string;
  kind: VariantKind;
  /** quick-pick values offered in the form (the seller can add their own) */
  suggestions?: readonly string[];
}

export interface ProductTypeTemplate {
  id: string;
  label: string;
  /** dimensions this type starts with; sellers can remove or add more */
  dimensions: DimensionTemplate[];
  /** offer a size chart editor */
  sizeChart?: { columns: SizeChartColumn[] };
}

const COLOR: DimensionTemplate = {
  name: "Color",
  kind: "color",
  suggestions: ["Black", "White", "Navy", "Grey", "Red", "Blue", "Green", "Maroon"],
};
const CLOTH_SIZE: DimensionTemplate = { name: "Size", kind: "size", suggestions: STANDARD_SIZES };

/**
 * Cotton-filled items (mattress, pillow, bolster…) priced by the cotton in them: one
 * "Cotton weight" option in kilograms, and every weight has its own price. Offered only
 * for the item types in COTTON_WEIGHT_ITEMS (shared/categoryTree.ts).
 */
export const COTTON_TYPE = "cotton";
export const COTTON_WEIGHT_OPTION = "Cotton weight";
export const MIN_COTTON_KG = 0.1;
export const MAX_COTTON_KG = 100;

/** "2 kg" / "2.5kg" / "2" → { kg }; null when it isn't a weight in range. */
export function parseWeight(value: string): { kg: number } | null {
  const m = /^\s*(\d+(?:\.\d{1,2})?)\s*(kg|kgs|kilo|kilos)?\s*$/i.exec(value);
  if (!m) return null;
  const kg = Number(m[1]);
  if (!(kg >= MIN_COTTON_KG) || kg > MAX_COTTON_KG) return null;
  return { kg };
}

export const formatWeight = (w: { kg: number }) => `${w.kg} kg`;

/** Smart fields per product type. Types refine an existing category; they are not new categories. */
export const PRODUCT_TYPES: ProductTypeTemplate[] = [
  { id: "general", label: "General product", dimensions: [] },
  {
    id: "tshirt",
    label: "T-shirt",
    dimensions: [CLOTH_SIZE, COLOR],
    sizeChart: {
      columns: [
        { label: "Chest", unit: "in" },
        { label: "Length", unit: "in" },
      ],
    },
  },
  {
    id: "shirt",
    label: "Shirt",
    dimensions: [CLOTH_SIZE, COLOR],
    sizeChart: {
      columns: [
        { label: "Chest", unit: "in" },
        { label: "Length", unit: "in" },
        { label: "Sleeve", unit: "in" },
      ],
    },
  },
  {
    id: "panjabi",
    label: "Panjabi",
    dimensions: [CLOTH_SIZE, COLOR],
    sizeChart: {
      columns: [
        { label: "Chest", unit: "in" },
        { label: "Length", unit: "in" },
      ],
    },
  },
  {
    id: "pants",
    label: "Pants",
    dimensions: [
      { name: "Waist", kind: "size", suggestions: ["28", "30", "32", "34", "36", "38", "40"] },
      { name: "Length", kind: "size", suggestions: ["30", "32", "34"] },
      COLOR,
    ],
    sizeChart: {
      columns: [
        { label: "Waist", unit: "in" },
        { label: "Hip", unit: "in" },
      ],
    },
  },
  {
    id: "shoes",
    label: "Shoes",
    dimensions: [
      {
        name: "Shoe Size",
        kind: "size",
        suggestions: ["38", "39", "40", "41", "42", "43", "44", "45"],
      },
      COLOR,
    ],
    sizeChart: { columns: [{ label: "Foot length", unit: "cm" }] },
  },
  {
    id: COTTON_TYPE,
    label: "Cotton-filled (priced by weight)",
    dimensions: [
      {
        name: COTTON_WEIGHT_OPTION,
        kind: "weight",
        suggestions: ["1 kg", "2 kg", "3 kg", "4 kg", "5 kg", "6 kg", "8 kg", "10 kg"],
      },
    ],
  },
  { id: "attar", label: "Attar", dimensions: [{ name: "Volume", kind: "volume" }] },
  { id: "perfume", label: "Perfume", dimensions: [{ name: "Volume", kind: "volume" }] },
  {
    id: "watch",
    label: "Watch",
    dimensions: [
      COLOR,
      { name: "Strap", kind: "custom", suggestions: ["Leather", "Metal", "Silicone", "Fabric"] },
    ],
  },
  {
    id: "bag",
    label: "Bag",
    dimensions: [
      COLOR,
      { name: "Capacity", kind: "custom", suggestions: ["15 L", "20 L", "25 L"] },
    ],
  },
];

export const PRODUCT_TYPE_IDS = PRODUCT_TYPES.map((t) => t.id) as [string, ...string[]];
export const productTypeById = (id: string | null | undefined) =>
  PRODUCT_TYPES.find((t) => t.id === id) ?? PRODUCT_TYPES[0]!;

/** "6 ml" / "100ml" / "1.5 L" → { amount, unit }; null when it isn't a volume. */
export function parseVolume(value: string): { amount: number; unit: string } | null {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(ml|l|g)\s*$/i.exec(value);
  if (!m) return null;
  const amount = Number(m[1]);
  if (!(amount > 0) || amount > 100_000) return null;
  return { amount, unit: m[2]!.toLowerCase() };
}

export const formatVolume = (v: { amount: number; unit: string }) =>
  `${v.amount} ${v.unit === "l" ? "L" : v.unit}`;

/** Human label of a variant in dimension order, e.g. "M / Black". */
export function variantLabel(
  dimensions: (Pick<VariantDimension, "name"> & { kind?: VariantKind })[],
  options: Record<string, string>,
): string {
  return dimensions
    .map((d) => {
      const v = options[d.name];
      // A bare "3 kg" says little in a cart: weights keep their option name.
      return v && d.kind === "weight" ? `${d.name}: ${v}` : v;
    })
    .filter(Boolean)
    .join(" / ");
}

export const variantPrice = (basePrice: number, v: Pick<ProductVariant, "price">) =>
  v.price ?? basePrice;

/** The variant whose options match the selection exactly (all dimensions chosen). */
export function findVariant<V extends Pick<ProductVariant, "options">>(
  dimensions: Pick<VariantDimension, "name">[],
  variants: V[],
  selection: Record<string, string | undefined>,
): V | null {
  if (dimensions.some((d) => !selection[d.name])) return null;
  return (
    variants.find((v) => dimensions.every((d) => v.options[d.name] === selection[d.name])) ?? null
  );
}
