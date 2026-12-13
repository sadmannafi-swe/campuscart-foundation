import { useState, type ReactNode } from "react";
import { ChevronDown, Minus, Plus, Ruler, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  COTTON_TYPE,
  CUSTOM_VARIANT_SUGGESTIONS,
  MAX_DIMENSIONS,
  MAX_STOCK,
  MAX_VARIANTS,
  PRODUCT_TYPES,
  VOLUME_UNITS,
  formatVolume,
  formatWeight,
  parseVolume,
  parseWeight,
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

export interface RowState {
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
export const comboKey = (values: string[]) => values.map((v) => v.toLowerCase()).join(SEP);

/** Every combination of the dimensions' values, in order. */
export function combinations(dims: VariantDimension[]): string[][] {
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
    const cotton = s.typeId === COTTON_TYPE;
    const price =
      !cotton && (s.pricing === "same" || row.price.trim() === "") ? null : Number(row.price);
    if (cotton && !(price !== null && price > 0)) return `Set a price for ${label} of cotton.`;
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
    variant_pricing: s.typeId === COTTON_TYPE ? "per_variant" : s.pricing,
    variant_options: dims,
    variants,
    size_chart: chart,
  };
}

/* ---------------------------------------------------------------------------------- */
/* Step: options (what it comes in)                                                   */
/* ---------------------------------------------------------------------------------- */

const SWATCH: Record<string, string> = {
  black: "#111827",
  white: "#ffffff",
  navy: "#1f2f5c",
  grey: "#9ca3af",
  gray: "#9ca3af",
  red: "#dc2626",
  blue: "#2563eb",
  green: "#16a34a",
  maroon: "#7a1f2b",
  yellow: "#facc15",
  pink: "#ec4899",
  purple: "#7c3aed",
  brown: "#8b5a2b",
  orange: "#f97316",
  beige: "#e8d9c0",
  cream: "#f5ecd7",
  silver: "#c0c4cc",
  gold: "#d4a72c",
};

/** A chip that pops when it's switched on. */
function Chip({
  on,
  onClick,
  children,
  dashed,
  label,
}: {
  on?: boolean;
  onClick: () => void;
  children: ReactNode;
  dashed?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={dashed ? undefined : !!on}
      aria-label={label}
      onClick={onClick}
      className={cn(
        "inline-flex h-10 min-w-12 items-center justify-center gap-1.5 rounded-xl border-[1.5px] px-3.5 text-sm font-semibold transition-[background-color,border-color,color,transform] duration-200 active:scale-95",
        on
          ? "chip-pop border-primary bg-primary text-primary-foreground"
          : "border-border bg-surface hover:border-primary/40",
        dashed && "border-dashed text-primary",
      )}
    >
      {children}
    </button>
  );
}

/**
 * "What is it?" (smart template) and the option chips: tap the sizes / colours / volumes
 * the seller has. Values outside the suggestions are added with "+ Other".
 */
export function OptionsEditor({
  value: s,
  onChange,
  allowCotton = false,
}: {
  value: VariantState;
  onChange: (next: VariantState) => void;
  /** Cotton-weight pricing is offered only for cotton-filled Home & Living items. */
  allowCotton?: boolean;
}) {
  const cotton = s.typeId === COTTON_TYPE;
  const types = PRODUCT_TYPES.filter((t) => t.id !== COTTON_TYPE || allowCotton || cotton);
  const template = productTypeById(s.typeId);
  const setDims = (dims: VariantDimension[]) => onChange({ ...s, dims });
  const setDim = (i: number, d: Partial<VariantDimension>) =>
    setDims(s.dims.map((x, j) => (j === i ? { ...x, ...d } : x)));

  function chooseType(typeId: string) {
    if (typeId === s.typeId) return;
    const t = productTypeById(typeId);
    const hasData = s.dims.some((d) => d.values.length > 0);
    if (hasData && !window.confirm("Switch product type? The options you picked will be cleared."))
      return;
    onChange({
      ...s,
      typeId,
      dims: t.dimensions.map((d) => ({ name: d.name, kind: d.kind, values: [] })),
      chart: t.sizeChart ? s.chart : null,
      // Each cotton weight has its own price.
      pricing: typeId === COTTON_TYPE ? "per_variant" : s.pricing,
    });
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="mb-2 text-sm font-semibold">What is it?</p>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Product type">
          {types.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={s.typeId === t.id}
              onClick={() => chooseType(t.id)}
              className={cn(
                "rounded-full border-[1.5px] px-3 py-1.5 text-xs font-semibold transition-colors",
                s.typeId === t.id
                  ? "chip-pop border-primary bg-primary-soft text-primary"
                  : "border-border bg-surface text-muted-foreground hover:border-primary/40",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {s.dims.map((d, i) => (
        <DimensionChips
          key={`${d.name}-${i}`}
          index={i}
          dim={d}
          suggestions={template.dimensions.find((t) => t.name === d.name)?.suggestions ?? []}
          onChange={(patch) => setDim(i, patch)}
          onRemove={cotton ? null : () => setDims(s.dims.filter((_, j) => j !== i))}
        />
      ))}

      {cotton && (
        <p className="rounded-xl bg-primary-soft p-3 text-xs text-primary">
          Pick the cotton weights you sell (kg). You set a separate price for each weight in the
          next step, and buyers see the price change as they choose a weight.
        </p>
      )}
      {!cotton && s.dims.length < MAX_DIMENSIONS && (
        <AddOption
          existing={s.dims.map((d) => d.name.toLowerCase())}
          onAdd={(name, kind) => setDims([...s.dims, { name, kind, values: [] }])}
        />
      )}
    </div>
  );
}

function DimensionChips({
  index,
  dim,
  suggestions,
  onChange,
  onRemove,
}: {
  index: number;
  dim: VariantDimension;
  suggestions: readonly string[];
  onChange: (patch: Partial<VariantDimension>) => void;
  onRemove: (() => void) | null;
}) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [unit, setUnit] = useState<string>("ml");
  const isVolume = dim.kind === "volume";
  const isWeight = dim.kind === "weight";
  const has = (v: string) => dim.values.some((x) => x.toLowerCase() === v.toLowerCase());
  const toggle = (v: string) =>
    onChange({
      values: has(v)
        ? dim.values.filter((x) => x.toLowerCase() !== v.toLowerCase())
        : [...dim.values, v],
    });
  // Suggestions first, then the seller's own values, without duplicates.
  const pool = [
    ...suggestions,
    ...dim.values.filter((v) => !suggestions.some((x) => x.toLowerCase() === v.toLowerCase())),
  ];

  function addDraft() {
    let v = draft.trim().slice(0, 30);
    if (!v) return;
    if (isVolume) {
      const parsed = parseVolume(/^\d+(\.\d+)?$/.test(v) ? `${v} ${unit}` : v);
      if (!parsed) return;
      v = formatVolume(parsed);
    }
    if (isWeight) {
      const parsed = parseWeight(v);
      if (!parsed) return;
      v = formatWeight(parsed);
    }
    if (!has(v)) onChange({ values: [...dim.values, v] });
    setDraft("");
  }

  return (
    <section
      className="wiz-rise rounded-2xl border border-border bg-surface p-4"
      style={{ animationDelay: `${index * 60}ms` }}
      aria-label={`${dim.name} options`}
    >
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold">{dim.name}</h3>
        <span className="text-[11px] text-muted-foreground">
          {dim.values.length ? `${dim.values.length} selected` : "tap the ones you have"}
        </span>
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Remove ${dim.name}`}
            className="ml-auto grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-destructive"
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {pool.map((v) => (
          <Chip key={v} on={has(v)} onClick={() => toggle(v)}>
            {dim.kind === "color" && SWATCH[v.toLowerCase()] && (
              <i
                className="size-3.5 rounded-full border border-black/15"
                style={{ background: SWATCH[v.toLowerCase()] }}
                aria-hidden="true"
              />
            )}
            {v}
          </Chip>
        ))}
        {!adding && (
          <Chip dashed onClick={() => setAdding(true)} label={`Add another ${dim.name}`}>
            <Plus className="size-3.5" aria-hidden="true" />
            {isVolume ? "Add volume" : isWeight ? "Add weight" : "Other"}
          </Chip>
        )}
      </div>
      {adding && (
        <div className="wiz-rise mt-3 flex gap-2">
          <Input
            autoComplete="off"
            autoFocus
            aria-label={isVolume ? "Volume amount" : isWeight ? "Weight in kg" : `New ${dim.name}`}
            value={draft}
            inputMode={isVolume || isWeight ? "decimal" : "text"}
            placeholder={
              isVolume
                ? "Amount, e.g. 6"
                : isWeight
                  ? "Kilograms, e.g. 2.5"
                  : `Type a ${dim.name.toLowerCase()}`
            }
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addDraft();
              }
            }}
            className="h-10"
          />
          {isVolume && (
            <select
              aria-label="Unit"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              className="h-10 rounded-md border border-input bg-background px-2 text-sm"
            >
              {VOLUME_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u === "l" ? "L" : u}
                </option>
              ))}
            </select>
          )}
          <Button type="button" className="h-10" onClick={addDraft}>
            Add
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="h-10 px-2"
            aria-label="Close"
            onClick={() => {
              setAdding(false);
              setDraft("");
            }}
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>
      )}
    </section>
  );
}

function AddOption({
  existing,
  onAdd,
}: {
  existing: string[];
  onAdd: (name: string, kind: VariantKind) => void;
}) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState("");
  const options: { name: string; kind: VariantKind }[] = [
    { name: "Size", kind: "size" as const },
    { name: "Volume", kind: "volume" as const },
    ...CUSTOM_VARIANT_SUGGESTIONS.map((name) => ({
      name,
      kind: (name === "Color" ? "color" : "custom") as VariantKind,
    })),
  ].filter((o) => !existing.includes(o.name.toLowerCase()));

  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-start gap-2 rounded-2xl text-left border-[1.5px] border-dashed border-border bg-surface px-4 py-3 text-sm font-semibold text-primary transition-colors hover:border-primary/40"
      >
        <Plus className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          Add another option
          <span className="block text-xs font-normal text-muted-foreground">
            Colour, material, volume…
          </span>
        </span>
      </button>
    );
  return (
    <div className="wiz-rise space-y-2 rounded-2xl border border-border bg-surface p-4">
      <p className="text-sm font-semibold">Add an option</p>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <Chip
            key={o.name}
            onClick={() => {
              onAdd(o.name, o.kind);
              setOpen(false);
            }}
          >
            + {o.name}
          </Chip>
        ))}
      </div>
      <div className="flex gap-2">
        <Input
          autoComplete="off"
          aria-label="Custom option name"
          value={custom}
          placeholder="Or type one, e.g. Flavour"
          onChange={(e) => setCustom(e.target.value.slice(0, 30))}
          className="h-10"
        />
        <Button
          type="button"
          variant="outline"
          className="h-10"
          disabled={!custom.trim() || existing.includes(custom.trim().toLowerCase())}
          onClick={() => {
            onAdd(custom.trim(), "custom");
            setCustom("");
            setOpen(false);
          }}
        >
          Add
        </Button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------------- */
/* Step: price & stock                                                                */
/* ---------------------------------------------------------------------------------- */

/** − [n] + with a little bump when the number changes. */
function Stepper({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  const n = Number(value) || 0;
  const set = (x: number) => onChange(String(Math.max(0, Math.min(MAX_STOCK, x))));
  return (
    <div className="flex h-10 items-center overflow-hidden rounded-xl border-[1.5px] border-border bg-surface">
      <button
        type="button"
        aria-label={`Less ${label}`}
        onClick={() => set(n - 1)}
        disabled={n <= 0}
        className="grid h-full w-9 place-items-center text-primary transition-colors hover:bg-muted disabled:opacity-30"
      >
        <Minus className="size-4" aria-hidden="true" />
      </button>
      <input
        key={value}
        aria-label={`Stock for ${label}`}
        type="number"
        inputMode="numeric"
        min={0}
        value={value}
        placeholder="0"
        onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, "").slice(0, 6))}
        className="num-bump h-full w-11 bg-transparent text-center text-sm font-semibold outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
      />
      <button
        type="button"
        aria-label={`More ${label}`}
        onClick={() => set(n + 1)}
        className="grid h-full w-9 place-items-center text-primary transition-colors hover:bg-muted"
      >
        <Plus className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export function PriceStockEditor({
  value: s,
  onChange,
  basePrice,
}: {
  value: VariantState;
  onChange: (next: VariantState) => void;
  basePrice: string;
}) {
  const [showSku, setShowSku] = useState(() => Object.values(s.rows).some((r) => r.sku));
  const [fill, setFill] = useState("");
  const template = productTypeById(s.typeId);
  const combos = combinations(s.dims);
  const cotton = s.typeId === COTTON_TYPE;
  const perVariant = cotton || s.pricing === "per_variant";
  const empty: RowState = { price: "", stock: "", sku: "" };
  const setRow = (k: string, row: RowState) => onChange({ ...s, rows: { ...s.rows, [k]: row } });
  const fillAll = () => {
    const rows = { ...s.rows };
    for (const values of combos) {
      const k = comboKey(values);
      rows[k] = { ...(rows[k] ?? empty), stock: fill };
    }
    onChange({ ...s, rows });
  };
  const hasSize = s.dims.some((d) => d.kind === "size");

  return (
    <div className="space-y-4">
      {cotton ? (
        <p className="rounded-xl bg-primary-soft p-3 text-xs text-primary">
          Set the price of each cotton weight. Buyers pay the price of the weight they choose.
        </p>
      ) : (
        <div>
          <p className="mb-2 text-sm font-semibold">Price for each variant</p>
          <div
            role="radiogroup"
            aria-label="Variant pricing"
            className="relative grid grid-cols-2 rounded-xl bg-muted p-1"
          >
            <span
              aria-hidden="true"
              className="absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-lg bg-surface shadow-sm transition-transform duration-300 ease-[cubic-bezier(.2,.8,.2,1)]"
              style={{ transform: perVariant ? "translateX(100%)" : "none" }}
            />
            {(
              [
                ["same", `Same price for all${basePrice ? ` · ৳${basePrice}` : ""}`],
                ["per_variant", "Different price per variant"],
              ] as const
            ).map(([v, text]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={s.pricing === v}
                onClick={() => onChange({ ...s, pricing: v })}
                className={cn(
                  "relative z-10 rounded-lg px-2 py-2 text-xs font-semibold transition-colors",
                  s.pricing === v ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {text}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[11px] text-muted-foreground">
            {perVariant
              ? `An empty price uses the product price${basePrice ? ` (৳${basePrice})` : ""}.`
              : "Every variant sells at the product price."}
          </p>
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold">
          Stock{" "}
          <span className="font-normal text-muted-foreground">· {combos.length} variants</span>
        </p>
        <div className="flex items-center gap-1.5">
          <Input
            autoComplete="off"
            aria-label="Stock for all variants"
            type="number"
            min={0}
            inputMode="numeric"
            placeholder="Set all"
            value={fill}
            onChange={(e) => setFill(e.target.value)}
            className="h-8 w-24 text-xs"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            disabled={fill === ""}
            onClick={fillAll}
          >
            Apply
          </Button>
        </div>
      </div>

      <ul className="divide-y divide-border rounded-2xl border border-border bg-surface px-3">
        {combos.map((values, i) => {
          const k = comboKey(values);
          const row = s.rows[k] ?? empty;
          const label = values.join(" / ");
          const soldOut = row.stock !== "" && Number(row.stock) === 0;
          return (
            <li
              key={k}
              data-testid="variant-row"
              className="wiz-rise py-2.5"
              style={{ animationDelay: `${Math.min(i, 12) * 35}ms` }}
            >
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{label}</p>
                  {soldOut && (
                    <span className="mt-0.5 inline-block rounded-full bg-destructive/10 px-2 py-px text-[10px] font-bold text-destructive">
                      Sold out
                    </span>
                  )}
                </div>
                {perVariant && (
                  <div className="wiz-rise relative">
                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted-foreground">
                      ৳
                    </span>
                    <Input
                      autoComplete="off"
                      aria-label={`Price for ${label}`}
                      type="number"
                      min={0}
                      inputMode="decimal"
                      placeholder={basePrice || "Price"}
                      value={row.price}
                      onChange={(e) => setRow(k, { ...row, price: e.target.value })}
                      className="h-10 w-[5.5rem] pl-6 text-sm font-semibold"
                    />
                  </div>
                )}
                <Stepper
                  label={label}
                  value={row.stock}
                  onChange={(stock) => setRow(k, { ...row, stock })}
                />
              </div>
              {showSku && (
                <Input
                  autoComplete="off"
                  aria-label={`SKU for ${label}`}
                  placeholder="SKU code (optional)"
                  maxLength={40}
                  value={row.sku}
                  onChange={(e) => setRow(k, { ...row, sku: e.target.value })}
                  className="wiz-rise mt-2 h-9 text-xs"
                />
              )}
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setShowSku((v) => !v)}
          className="text-xs font-semibold text-primary hover:underline"
        >
          {showSku ? "Hide SKU codes" : "Add SKU codes (optional)"}
        </button>
      </div>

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

export function SizeChartEditor({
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
                          autoComplete="off"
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
                          autoComplete="off"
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
                          autoComplete="off"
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
                          autoComplete="off"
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
