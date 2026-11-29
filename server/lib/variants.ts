import { z } from "zod";
import {
  MAX_DIMENSIONS,
  MAX_STOCK,
  MAX_VALUES,
  MAX_VARIANTS,
  PRODUCT_TYPE_IDS,
  VARIANT_KINDS,
  parseVolume,
  type ProductVariant,
  type SizeChart,
  type VariantDimension,
} from "../../shared/variants";
import { badRequest, newId } from "./http";

const label = (max: number) => z.string().trim().min(1).max(max);
const uuid = z.string().uuid();

export const variantFieldsSchema = z.object({
  product_type: z.enum(PRODUCT_TYPE_IDS).optional(),
  /** "same": one price for every variant; "per_variant": each variant may have its own. */
  variant_pricing: z.enum(["same", "per_variant"]).optional(),
  variant_options: z
    .array(
      z.object({
        name: label(30),
        kind: z.enum(VARIANT_KINDS),
        values: z.array(label(30)).min(1, "Add at least one option value").max(MAX_VALUES),
      }),
    )
    .max(MAX_DIMENSIONS, `Use at most ${MAX_DIMENSIONS} option types`)
    .optional(),
  variants: z
    .array(
      z.object({
        id: uuid.optional(),
        options: z.record(z.string(), z.string()),
        price: z.number().min(0).max(10_000_000).nullable().optional(),
        stock: z.number().int().min(0, "Stock can't be negative").max(MAX_STOCK),
        sku: z.string().trim().max(40).nullable().optional(),
      }),
    )
    .max(MAX_VARIANTS, `Use at most ${MAX_VARIANTS} variants`)
    .optional(),
  size_chart: z
    .object({
      columns: z
        .array(z.object({ label: label(30), unit: z.string().trim().max(10) }))
        .min(1)
        .max(8),
      rows: z
        .array(z.object({ size: label(20), values: z.array(z.string().trim().max(15)) }))
        .min(1)
        .max(30),
    })
    .nullable()
    .optional(),
});
export type VariantFieldsInput = z.infer<typeof variantFieldsSchema>;

export interface NormalizedVariants {
  product_type: string;
  variant_pricing: "same" | "per_variant";
  variant_options: VariantDimension[];
  variants: ProductVariant[];
  size_chart: SizeChart | null;
}

const key = (s: string) => s.trim().toLowerCase();
const money = (n: number) => Math.round(n * 100) / 100;

/**
 * Validates the variant matrix against its dimensions and returns the stored form.
 * Ids of variants that already exist on the product are kept (so carts and orders keep
 * pointing at them); anything else gets a fresh server id.
 */
export function normalizeVariants(
  input: VariantFieldsInput,
  existing: ProductVariant[] = [],
): NormalizedVariants {
  const dims = (input.variant_options ?? []).map((d) => ({
    name: d.name.trim(),
    kind: d.kind,
    values: d.values.map((v) => v.trim()),
  }));
  const seenDims = new Set<string>();
  for (const d of dims) {
    if (seenDims.has(key(d.name))) throw badRequest(`Option "${d.name}" is listed twice`);
    seenDims.add(key(d.name));
    const seen = new Set<string>();
    for (const v of d.values) {
      if (seen.has(key(v))) throw badRequest(`"${v}" is listed twice under ${d.name}`);
      seen.add(key(v));
      if (d.kind === "volume" && !parseVolume(v))
        throw badRequest(`"${v}" isn't a volume — use a number and unit, e.g. 6 ml`);
    }
  }

  const rows = input.variants ?? [];
  if (dims.length === 0 && rows.length > 0)
    throw badRequest("Variants need at least one option type");
  if (dims.length > 0 && rows.length === 0) throw badRequest("Add at least one variant");

  // Older products have no mode: they used per-variant prices if any variant had one.
  const pricing =
    input.variant_pricing ?? (rows.some((r) => r.price != null) ? "per_variant" : "same");
  const existingIds = new Set(existing.map((v) => v.id));
  const combos = new Set<string>();
  const usedIds = new Set<string>();
  const variants: ProductVariant[] = rows.map((r) => {
    const names = Object.keys(r.options);
    if (names.length !== dims.length || dims.some((d) => !(d.name in r.options)))
      throw badRequest("Every variant needs one value for each option");
    // Values match case-insensitively and are stored as the dimension spells them.
    const options = Object.fromEntries(
      dims.map((d) => {
        const given = r.options[d.name]!;
        const value = d.values.find((v) => key(v) === key(given));
        if (!value) throw badRequest(`"${given}" is not one of the ${d.name} options`);
        return [d.name, value];
      }),
    );
    const combo = dims.map((d) => key(options[d.name]!)).join("\u0000");
    if (combos.has(combo)) throw badRequest("The same variant is listed twice");
    combos.add(combo);
    const id = r.id && existingIds.has(r.id) && !usedIds.has(r.id) ? r.id : newId();
    usedIds.add(id);
    const volDim = dims.find((d) => d.kind === "volume");
    return {
      id,
      options,
      // Same-price mode ignores any per-variant price sent by the client.
      price:
        pricing === "same" || r.price === null || r.price === undefined ? null : money(r.price),
      stock: r.stock,
      sku: r.sku?.trim() || null,
      volume: volDim ? parseVolume(options[volDim.name]!) : null,
    };
  });

  let size_chart: SizeChart | null = null;
  if (input.size_chart) {
    const { columns, rows: chartRows } = input.size_chart;
    if (chartRows.some((r) => r.values.length !== columns.length))
      throw badRequest("Every size chart row needs a value for each column");
    size_chart = {
      columns: columns.map((c) => ({ label: c.label.trim(), unit: c.unit.trim() })),
      rows: chartRows.map((r) => ({ size: r.size.trim(), values: r.values.map((v) => v.trim()) })),
    };
  }

  return {
    product_type: input.product_type ?? "general",
    variant_pricing: pricing,
    variant_options: dims,
    variants,
    size_chart,
  };
}

/** A variant product is in stock while any variant has stock; others keep their toggle. */
export const variantsInStock = (variants: ProductVariant[]) => variants.some((v) => v.stock > 0);
