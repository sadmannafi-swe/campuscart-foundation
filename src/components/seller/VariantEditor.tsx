import { useState } from "react";
import { ChevronDown, Plus, Ruler, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  CUSTOM_VARIANT_SUGGESTIONS,
  MAX_DIMENSIONS,
  MAX_VARIANTS,
  PRODUCT_TYPES,
  VOLUME_UNITS,
  formatVolume,
  parseVolume,
  productTypeById,
  type ProductVariant,
  type SizeChart,
  type VariantDimension,
  type VariantKind,
} from "@shared/variants";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------------------- */
/* State                                                                              */
/* ---------------------------------------------------------------------------------- */

interface RowState {
  id?: string | undefined;
  price: string;
  stock: string;
  sku: string;
}

export interface VariantState {
  typeId: string;
  /** "same": the product price for every variant; "per_variant": a price per row */
  pricing: "same" | "per_variant";
  dims: VariantDimension[];
  /** keyed by comboKey(); kept for removed values too, so re-adding restores the row */
  rows: Record<string, RowState>;
  chart: SizeChart | null;
}

const SEP = "\u0001";
const comboKey = (values: string[]) => values.map((v) => v.toLowerCase()).join(SEP);

/** Every combination of the dimensions' values, in order. */
function combinations(dims: VariantDimension[]): string[][] {
  if (dims.length === 0 || dims.some((d) => d.values.length === 0)) return [];
  return dims.reduce<string[][]>(
    (acc, d) => acc.flatMap((prefix) => d.values.map((v) => [...prefix, v])),
    [[]],
  );
}

export function initialVariantState(product?: {
  product_type?: string | undefined;
  variant_options?: VariantDimension[] | undefined;
  variants?: ProductVariant[] | undefined;
  size_chart?: SizeChart | null | undefined;
  variant_pricing?: "same" | "per_variant" | undefined;
}): VariantState {
  const dims = product?.variant_options ?? [];
  const rows: Record<string, RowState> = {};
  for (const v of product?.variants ?? []) {
    rows[comboKey(dims.map((d) => v.options[d.name] ?? ""))] = {
      id: v.id,
      price: v.price == null ? "" : String(v.price),
      stock: String(v.stock),
      sku: v.sku ?? "",
    };
  }
  return {
    typeId: product?.product_type ?? "general",
    // Older products have no mode: per-variant if any variant had its own price.
    pricing:
      product?.variant_pricing ??
      ((product?.variants ?? []).some((v) => v.price != null) ? "per_variant" : "same"),
    dims,
    rows,
    chart: product?.size_chart ?? null,
  };
}

export interface VariantPayload {
  product_type: string;
  variant_pricing: "same" | "per_variant";
  variant_options: VariantDimension[];
  variants: {
    id?: string | undefined;
    options: Record<string, string>;
    price: number | null;
    stock: number;
    sku: string | null;
  }[];
  size_chart: SizeChart | null;
}

/** The API payload, or an error message to show the seller. */
export function variantPayload(s: VariantState): VariantPayload | string {
  const dims = s.dims.map((d) => ({ ...d, name: d.name.trim() }));
  for (const d of dims) {
    if (!d.name) return "Give every option a name (e.g. Size).";
    if (d.values.length === 0) return `Add at least one value for ${d.name}.`;
  }
  const combos = combinations(dims);
  if (combos.length > MAX_VARIANTS)
    return `That makes ${combos.length} variants — the limit is ${MAX_VARIANTS}. Remove some values.`;
  const variants: VariantPayload["variants"] = [];
  for (const values of combos) {
    const row = s.rows[comboKey(values)];
    const label = values.join(" / ");
    const stock = Number(row?.stock ?? "");
    if (!row || row.stock.trim() === "" || !Number.isInteger(stock) || stock < 0)
      return `Enter the stock for ${label} (0 or more).`;
    const price = s.pricing === "same" || row.price.trim() === "" ? null : Number(row.price);
    if (price !== null && !(price >= 0)) return `The price for ${label} isn't valid.`;
    variants.push({
      id: row.id,
      options: Object.fromEntries(dims.map((d, i) => [d.name, values[i]!])),
      price,
      stock,
      sku: row.sku.trim() || null,
    });
  }
  let chart: SizeChart | null = null;
  if (s.chart) {
    if (s.chart.columns.some((c) => !c.label.trim())) return "Give every size chart column a name.";
    // Rows without a size or without any measurement are dropped; an empty chart is no chart.
    const rows = s.chart.rows.filter((r) => r.size.trim() && r.values.some((v) => v.trim()));
    chart = rows.length ? { columns: s.chart.columns, rows } : null;
  }
  return {
    product_type: s.typeId,
    variant_pricing: s.pricing,
    variant_options: dims,
    variants,
    size_chart: chart,
  };
}

/* ---------------------------------------------------------------------------------- */
/* Editor                                                                             */
/* ---------------------------------------------------------------------------------- */

export function VariantEditor({
  value: s,
  onChange,
  basePrice,
}: {
  value: VariantState;
  onChange: (next: VariantState) => void;
  basePrice: string;
}) {
  const template = productTypeById(s.typeId);
  const combos = combinations(s.dims);
  const hasSize = s.dims.some((d) => d.kind === "size");

  const setDims = (dims: VariantDimension[]) => onChange({ ...s, dims });
  const setDim = (i: number, d: Partial<VariantDimension>) =>
    setDims(s.dims.map((x, j) => (j === i ? { ...x, ...d } : x)));

  function chooseType(typeId: string) {
    const t = productTypeById(typeId);
    const hasData = s.dims.some((d) => d.values.length > 0);
    if (
      hasData &&
      typeId !== s.typeId &&
      !window.confirm("Switch product type? The options you added will be replaced.")
    )
      return;
    onChange({
      ...s,
      typeId,
      dims:
        hasData && typeId === s.typeId
          ? s.dims
          : t.dimensions.map((d) => ({ name: d.name, kind: d.kind, values: [] })),
      chart: t.sizeChart ? s.chart : null,
    });
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="p-type">Product type</Label>
        <select
          id="p-type"
          value={s.typeId}
          onChange={(e) => chooseType(e.target.value)}
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
        >
          {PRODUCT_TYPES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
        <p className="text-[11px] text-muted-foreground">
          Picks the right options for you (sizes, volume…). Variants are always optional.
        </p>
      </div>

      <section
        className="space-y-3 rounded-xl border border-border p-3"
        aria-labelledby="variants-h"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 id="variants-h" className="text-sm font-semibold">
            Options &amp; variants{" "}
            <span className="font-normal text-muted-foreground">(optional)</span>
          </h3>
          {s.dims.length > 0 && (
            <button
              type="button"
              className="text-xs font-semibold text-destructive hover:underline"
              onClick={() => onChange({ ...s, dims: [], chart: null })}
            >
              Remove all
            </button>
          )}
        </div>

        {s.dims.map((d, i) => (
          <DimensionEditor
            key={i}
            dim={d}
            suggestions={template.dimensions.find((t) => t.name === d.name)?.suggestions ?? []}
            onChange={(patch) => setDim(i, patch)}
            onRemove={() => setDims(s.dims.filter((_, j) => j !== i))}
          />
        ))}

        {s.dims.length < MAX_DIMENSIONS && (
          <AddDimension
            existing={s.dims.map((d) => d.name.toLowerCase())}
            onAdd={(name, kind) => setDims([...s.dims, { name, kind, values: [] }])}
          />
        )}

        {combos.length > 0 && (
          <VariantMatrix
            combos={combos}
            rows={s.rows}
            basePrice={basePrice}
            pricing={s.pricing}
            onPricing={(pricing) => onChange({ ...s, pricing })}
            onRow={(k, row) => onChange({ ...s, rows: { ...s.rows, [k]: row } })}
          />
        )}
      </section>

      {(template.sizeChart || hasSize) && (
        <SizeChartEditor
          chart={s.chart}
          defaultColumns={template.sizeChart?.columns ?? [{ label: "Chest", unit: "in" }]}
          sizes={s.dims.find((d) => d.kind === "size")?.values ?? []}
          onChange={(chart) => onChange({ ...s, chart })}
        />
      )}
    </div>
  );
}

function DimensionEditor({
  dim,
  suggestions,
  onChange,
  onRemove,
}: {
  dim: VariantDimension;
  suggestions: readonly string[];
  onChange: (patch: Partial<VariantDimension>) => void;
  onRemove: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [unit, setUnit] = useState<string>("ml");
  const isVolume = dim.kind === "volume";
  const has = (v: string) => dim.values.some((x) => x.toLowerCase() === v.toLowerCase());

  function add(raw: string) {
    let v = raw.trim().slice(0, 30);
    if (!v) return;
    if (isVolume) {
      const parsed = parseVolume(/^\d+(\.\d+)?$/.test(v) ? `${v} ${unit}` : v);
      if (!parsed) return;
      v = formatVolume(parsed);
    }
    if (!has(v)) onChange({ values: [...dim.values, v] });
    setDraft("");
  }

  return (
    <div className="rounded-lg bg-muted/40 p-3">
      <div className="flex items-center gap-2">
        <Input
          aria-label="Option name"
          value={dim.name}
          onChange={(e) => onChange({ name: e.target.value.slice(0, 30) })}
          className="h-9 max-w-44 font-semibold"
        />
        <span className="text-[11px] uppercase tracking-wide text-muted-foreground">
          {dim.kind}
        </span>
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${dim.name || "option"}`}
          className="ml-auto grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-background hover:text-destructive"
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </button>
      </div>

      {dim.values.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={`${dim.name} values`}>
          {dim.values.map((v) => (
            <li
              key={v}
              className="flex items-center gap-1 rounded-full bg-background px-2.5 py-1 text-xs font-medium shadow-sm"
            >
              {v}
              <button
                type="button"
                aria-label={`Remove ${v}`}
                onClick={() => onChange({ values: dim.values.filter((x) => x !== v) })}
                className="text-muted-foreground hover:text-destructive"
              >
                <X className="size-3" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {suggestions.filter((v) => !has(v)).length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {suggestions
            .filter((v) => !has(v))
            .map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => add(v)}
                className="rounded-full border border-dashed border-primary/40 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary-soft/50"
              >
                + {v}
              </button>
            ))}
        </div>
      )}

      <div className="mt-2 flex gap-2">
        <Input
          aria-label={isVolume ? "Volume amount" : `Add ${dim.name || "value"}`}
          value={draft}
          inputMode={isVolume ? "decimal" : "text"}
          placeholder={
            isVolume ? "Amount, e.g. 6" : dim.kind === "size" ? "Custom size" : "Add a value"
          }
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add(draft);
            }
          }}
          className="h-9"
        />
        {isVolume && (
          <select
            aria-label="Unit"
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
          >
            {VOLUME_UNITS.map((u) => (
              <option key={u} value={u}>
                {u === "l" ? "L" : u}
              </option>
            ))}
          </select>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9"
          onClick={() => add(draft)}
        >
          <Plus className="size-4" aria-hidden="true" />
          Add
        </Button>
      </div>
    </div>
  );
}

function AddDimension({
  existing,
  onAdd,
}: {
  existing: string[];
  onAdd: (name: string, kind: VariantKind) => void;
}) {
  const [custom, setCustom] = useState("");
  const options: { name: string; kind: VariantKind }[] = [
    { name: "Size", kind: "size" as const },
    { name: "Volume", kind: "volume" as const },
    ...CUSTOM_VARIANT_SUGGESTIONS.map((name) => ({
      name,
      kind: (name === "Color" ? "color" : "custom") as VariantKind,
    })),
  ].filter((o) => !existing.includes(o.name.toLowerCase()));

  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-muted-foreground">Add an option</p>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button
            key={o.name}
            type="button"
            onClick={() => onAdd(o.name, o.kind)}
            className="rounded-full border border-border px-2.5 py-1 text-xs font-medium hover:border-primary/50 hover:text-primary"
          >
            + {o.name}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <Input
          aria-label="Custom option name"
          value={custom}
          placeholder="Custom option, e.g. Flavour"
          onChange={(e) => setCustom(e.target.value.slice(0, 30))}
          className="h-9"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9"
          disabled={!custom.trim() || existing.includes(custom.trim().toLowerCase())}
          onClick={() => {
            onAdd(custom.trim(), "custom");
            setCustom("");
          }}
        >
          Add
        </Button>
      </div>
    </div>
  );
}

function VariantMatrix({
  combos,
  rows,
  basePrice,
  pricing,
  onPricing,
  onRow,
}: {
  combos: string[][];
  rows: Record<string, RowState>;
  basePrice: string;
  pricing: "same" | "per_variant";
  onPricing: (p: "same" | "per_variant") => void;
  onRow: (key: string, row: RowState) => void;
}) {
  const perVariant = pricing === "per_variant";
  const empty: RowState = { price: "", stock: "", sku: "" };
  const fillStock = (stock: string) => {
    for (const values of combos) {
      const k = comboKey(values);
      const row = rows[k] ?? empty;
      if (row.stock.trim() === "") onRow(k, { ...row, stock });
    }
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold">
          {combos.length} variant{combos.length === 1 ? "" : "s"}
        </p>
        <QuickFill onFill={fillStock} />
      </div>
      <div
        role="radiogroup"
        aria-label="Variant pricing"
        className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1"
      >
        {(
          [
            ["same", "Same price for all"],
            ["per_variant", "Different price per variant"],
          ] as const
        ).map(([value, text]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={pricing === value}
            onClick={() => onPricing(value)}
            className={cn(
              "rounded-md px-2 py-1.5 text-xs font-semibold text-muted-foreground transition-colors",
              pricing === value && "bg-background text-foreground shadow-sm",
            )}
          >
            {text}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-muted-foreground">
        {perVariant
          ? `Set a price for each variant; an empty price uses the product price${basePrice ? ` (৳${basePrice})` : ""}.`
          : `Every variant sells at the product price${basePrice ? ` (৳${basePrice})` : ""}.`}{" "}
        Set stock to 0 for options you don't have right now.
      </p>
      <ul className="space-y-2">
        {combos.map((values) => {
          const k = comboKey(values);
          const row = rows[k] ?? empty;
          const label = values.join(" / ");
          return (
            <li
              key={k}
              className={cn(
                "grid grid-cols-2 gap-2 rounded-lg border border-border p-2 sm:items-center",
                perVariant
                  ? "sm:grid-cols-[minmax(0,1.3fr)_1fr_1fr_1fr]"
                  : "sm:grid-cols-[minmax(0,1.3fr)_1fr_1fr]",
              )}
              data-testid="variant-row"
            >
              <p className="col-span-2 text-sm font-semibold sm:col-span-1">{label}</p>
              {perVariant && (
                <Input
                  aria-label={`Price for ${label}`}
                  type="number"
                  min={0}
                  step="1"
                  inputMode="decimal"
                  placeholder={basePrice ? `৳${basePrice}` : "Price"}
                  value={row.price}
                  onChange={(e) => onRow(k, { ...row, price: e.target.value })}
                  className="h-9"
                />
              )}
              <Input
                aria-label={`Stock for ${label}`}
                type="number"
                min={0}
                step="1"
                inputMode="numeric"
                placeholder="Stock"
                required
                value={row.stock}
                onChange={(e) => onRow(k, { ...row, stock: e.target.value })}
                className="h-9"
              />
              <Input
                aria-label={`SKU for ${label}`}
                placeholder="SKU (optional)"
                maxLength={40}
                value={row.sku}
                onChange={(e) => onRow(k, { ...row, sku: e.target.value })}
                className="col-span-2 h-9 sm:col-span-1"
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function QuickFill({ onFill }: { onFill: (stock: string) => void }) {
  const [v, setV] = useState("");
  return (
    <div className="flex items-center gap-1.5">
      <Input
        aria-label="Stock for all empty variants"
        type="number"
        min={0}
        placeholder="Stock for all"
        value={v}
        onChange={(e) => setV(e.target.value)}
        className="h-8 w-32 text-xs"
      />
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-8 text-xs"
        disabled={v === ""}
        onClick={() => onFill(v)}
      >
        Fill empty
      </Button>
    </div>
  );
}

function SizeChartEditor({
  chart,
  defaultColumns,
  sizes,
  onChange,
}: {
  chart: SizeChart | null;
  defaultColumns: { label: string; unit: string }[];
  sizes: string[];
  onChange: (chart: SizeChart | null) => void;
}) {
  const [open, setOpen] = useState(!!chart);
  const start = () => {
    onChange({
      columns: defaultColumns.map((c) => ({ ...c })),
      rows: (sizes.length ? sizes : ["M"]).map((size) => ({
        size,
        values: defaultColumns.map(() => ""),
      })),
    });
    setOpen(true);
  };
  const set = (c: SizeChart) => onChange(c);

  return (
    <section className="rounded-xl border border-border">
      <button
        type="button"
        onClick={() => (chart ? setOpen((o) => !o) : start())}
        aria-expanded={!!chart && open}
        className="flex w-full items-center gap-2 p-3 text-left text-sm font-semibold"
      >
        <Ruler className="size-4 text-primary" aria-hidden="true" />
        Size chart <span className="font-normal text-muted-foreground">(optional)</span>
        {chart ? (
          <ChevronDown
            className={cn("ml-auto size-4 transition-transform", open && "rotate-180")}
            aria-hidden="true"
          />
        ) : (
          <span className="ml-auto text-xs font-semibold text-primary">+ Add</span>
        )}
      </button>
      {chart && open && (
        <div className="space-y-3 border-t border-border p-3">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[22rem] border-separate border-spacing-1 text-sm">
              <thead>
                <tr>
                  <th className="w-20 text-left text-xs font-medium text-muted-foreground">Size</th>
                  {chart.columns.map((c, ci) => (
                    <th key={ci} className="align-bottom">
                      <div className="flex gap-1">
                        <Input
                          aria-label={`Column ${ci + 1} name`}
                          value={c.label}
                          maxLength={30}
                          onChange={(e) =>
                            set({
                              ...chart,
                              columns: chart.columns.map((x, j) =>
                                j === ci ? { ...x, label: e.target.value } : x,
                              ),
                            })
                          }
                          className="h-8 min-w-20 text-xs font-semibold"
                        />
                        <Input
                          aria-label={`Column ${ci + 1} unit`}
                          value={c.unit}
                          maxLength={10}
                          onChange={(e) =>
                            set({
                              ...chart,
                              columns: chart.columns.map((x, j) =>
                                j === ci ? { ...x, unit: e.target.value } : x,
                              ),
                            })
                          }
                          className="h-8 w-12 text-xs"
                        />
                        <button
                          type="button"
                          aria-label={`Remove column ${c.label}`}
                          disabled={chart.columns.length === 1}
                          onClick={() =>
                            set({
                              columns: chart.columns.filter((_, j) => j !== ci),
                              rows: chart.rows.map((r) => ({
                                ...r,
                                values: r.values.filter((_, j) => j !== ci),
                              })),
                            })
                          }
                          className="text-muted-foreground hover:text-destructive disabled:opacity-30"
                        >
                          <X className="size-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {chart.rows.map((r, ri) => (
                  <tr key={ri}>
                    <td>
                      <div className="flex items-center gap-1">
                        <Input
                          aria-label={`Row ${ri + 1} size`}
                          value={r.size}
                          maxLength={20}
                          onChange={(e) =>
                            set({
                              ...chart,
                              rows: chart.rows.map((x, j) =>
                                j === ri ? { ...x, size: e.target.value } : x,
                              ),
                            })
                          }
                          className="h-8 w-16 min-w-16 text-xs font-semibold"
                        />
                        <button
                          type="button"
                          aria-label={`Remove row ${r.size}`}
                          onClick={() =>
                            set({ ...chart, rows: chart.rows.filter((_, j) => j !== ri) })
                          }
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <X className="size-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                    {r.values.map((v, ci) => (
                      <td key={ci}>
                        <Input
                          aria-label={`${r.size} ${chart.columns[ci]?.label ?? ""}`}
                          value={v}
                          maxLength={15}
                          inputMode="decimal"
                          onChange={(e) =>
                            set({
                              ...chart,
                              rows: chart.rows.map((x, j) =>
                                j === ri
                                  ? {
                                      ...x,
                                      values: x.values.map((y, k) =>
                                        k === ci ? e.target.value : y,
                                      ),
                                    }
                                  : x,
                              ),
                            })
                          }
                          className="h-8 text-xs"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={chart.rows.length >= 30}
              onClick={() =>
                set({
                  ...chart,
                  rows: [
                    ...chart.rows,
                    {
                      size: sizes.find((x) => !chart.rows.some((r) => r.size === x)) ?? "",
                      values: chart.columns.map(() => ""),
                    },
                  ],
                })
              }
            >
              <Plus className="size-4" aria-hidden="true" /> Row
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={chart.columns.length >= 8}
              onClick={() =>
                set({
                  columns: [...chart.columns, { label: "", unit: "in" }],
                  rows: chart.rows.map((r) => ({ ...r, values: [...r.values, ""] })),
                })
              }
            >
              <Plus className="size-4" aria-hidden="true" /> Measurement
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ml-auto text-destructive"
              onClick={() => {
                onChange(null);
                setOpen(false);
              }}
            >
              Remove chart
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
