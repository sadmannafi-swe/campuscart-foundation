import { useMemo, useState } from "react";
import { ChevronDown, Ruler } from "lucide-react";
import {
  findVariant,
  variantLabel,
  variantPrice,
  type ProductVariant,
  type SizeChart,
  type VariantDimension,
} from "@shared/variants";
import type { ChosenVariant } from "@/lib/cart";
import { cn } from "@/lib/utils";

/**
 * Selection state for a product's variants. A dimension with a single value is chosen
 * automatically; `chosen` is the matching in-stock variant once every option is picked.
 */
export function useVariantSelection(
  basePrice: number,
  dims: VariantDimension[] | undefined,
  variants: ProductVariant[] | undefined,
) {
  const dimensions = dims ?? [];
  const rows = variants ?? [];
  const [picked, setPicked] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      dimensions.filter((d) => d.values.length === 1).map((d) => [d.name, d.values[0]!]),
    ),
  );
  const [showErrors, setShowErrors] = useState(false);
  const variant = findVariant(dimensions, rows, picked);
  const missing = dimensions.filter((d) => !picked[d.name]).map((d) => d.name);
  const prices = rows.map((v) => variantPrice(basePrice, v));
  const chosen: ChosenVariant | null =
    variant && variant.stock > 0
      ? {
          id: variant.id,
          label: variantLabel(dimensions, variant.options),
          price: variantPrice(basePrice, variant),
          stock: variant.stock,
        }
      : null;

  return {
    hasVariants: dimensions.length > 0,
    dimensions,
    variants: rows,
    picked,
    pick: (name: string, value: string) => {
      setPicked((p) => (p[name] === value ? p : { ...p, [name]: value }));
    },
    variant,
    chosen,
    missing,
    minPrice: prices.length ? Math.min(...prices) : basePrice,
    maxPrice: prices.length ? Math.max(...prices) : basePrice,
    anyInStock: rows.some((v) => v.stock > 0),
    showErrors,
    /** True when the buyer may add/buy; otherwise shows what's missing. */
    validate: () => {
      if (dimensions.length === 0) return true;
      setShowErrors(true);
      return !!chosen;
    },
  };
}

export type VariantSelection = ReturnType<typeof useVariantSelection>;

/** Option chips. A value is disabled when no in-stock variant has it with the other picks. */
export function VariantPicker({ sel }: { sel: VariantSelection }) {
  const available = (dimName: string, value: string) =>
    sel.variants.some(
      (v) =>
        v.stock > 0 &&
        v.options[dimName] === value &&
        sel.dimensions.every(
          (d) =>
            d.name === dimName || !sel.picked[d.name] || v.options[d.name] === sel.picked[d.name],
        ),
    );
  // A value that exists for the other picks but is sold out (vs. a combination never offered).
  const exists = (dimName: string, value: string) =>
    sel.variants.some((v) => v.options[dimName] === value);

  return (
    <div className="mt-5 space-y-4" data-testid="variant-picker">
      {sel.dimensions.map((d) => {
        const err = sel.showErrors && !sel.picked[d.name];
        return (
          <fieldset key={d.name}>
            <legend className="flex items-baseline gap-2 text-sm font-semibold">
              {d.name}
              {sel.picked[d.name] && (
                <span className="font-normal text-muted-foreground">{sel.picked[d.name]}</span>
              )}
            </legend>
            <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label={d.name}>
              {d.values
                .filter((v) => exists(d.name, v))
                .map((value) => {
                  const on = sel.picked[d.name] === value;
                  const ok = available(d.name, value);
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      disabled={!ok}
                      title={ok ? undefined : "Out of stock"}
                      onClick={() => sel.pick(d.name, value)}
                      className={cn(
                        "min-w-11 cursor-pointer rounded-full border border-border px-4 py-2 text-sm transition-colors hover:border-primary",
                        on && "border-primary bg-primary-soft font-semibold text-primary",
                        !ok &&
                          "cursor-not-allowed border-dashed text-muted-foreground line-through opacity-60 hover:border-border",
                        err && "border-destructive/60",
                      )}
                    >
                      {value}
                    </button>
                  );
                })}
            </div>
            {err && (
              <p className="mt-1.5 text-xs font-medium text-destructive" role="alert">
                Please choose a {d.name.toLowerCase()}.
              </p>
            )}
          </fieldset>
        );
      })}
      {sel.variant && sel.variant.stock > 0 && sel.variant.stock <= 5 && (
        <p className="text-xs font-semibold text-warning">Only {sel.variant.stock} left</p>
      )}
    </div>
  );
}

/** The seller's size chart, shown only when the product has one. */
export function SizeChartTable({ chart }: { chart: SizeChart | null | undefined }) {
  const [open, setOpen] = useState(false);
  const cols = useMemo(() => chart?.columns ?? [], [chart]);
  if (!chart || chart.rows.length === 0) return null;
  return (
    <div className="mt-4 rounded-xl border border-border">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3 py-2.5 text-sm font-semibold"
      >
        <Ruler className="size-4 text-primary" aria-hidden="true" />
        Size chart
        <ChevronDown
          className={cn("ml-auto size-4 transition-transform", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div className="overflow-x-auto border-t border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-semibold">Size</th>
                {cols.map((c, i) => (
                  <th key={i} className="px-3 py-2 text-left font-semibold">
                    {c.label}
                    {c.unit && <span className="font-normal"> ({c.unit})</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {chart.rows.map((r, i) => (
                <tr key={i} className="border-t border-border">
                  <td className="px-3 py-2 font-semibold">{r.size}</td>
                  {r.values.map((v, j) => (
                    <td key={j} className="px-3 py-2">
                      {v || "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
