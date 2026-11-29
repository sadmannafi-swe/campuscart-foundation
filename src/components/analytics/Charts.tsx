import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  Area,
  ComposedChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import {
  ANALYTICS_RANGES,
  RANGE_LABEL,
  deltaPct,
  type AnalyticsRange,
  type Breakdown,
  type Heatmap,
  type Kpi,
  type SeriesPoint,
} from "@shared/analytics";
import { cn } from "@/lib/utils";

/* Colours. Single series = the brand ink (currentColor inside `text-primary`).
   Categorical slots 1–3 (validated: CVD ΔE 12.6, normal ΔE 23.0, all pairs). */
export const CATEGORICAL = ["#257de0", "#f47230", "#00b894"];
const PREVIOUS = "#9aa0b6";

export const taka = (n: number) =>
  `৳${n.toLocaleString("en-US", { maximumFractionDigits: n < 100 ? 2 : 0 })}`;
export const compact = (n: number) =>
  n >= 1e6
    ? `${(n / 1e6).toFixed(1)}M`
    : n >= 1e4
      ? `${(n / 1e3).toFixed(0)}k`
      : n >= 1e3
        ? `${(n / 1e3).toFixed(1)}k`
        : String(Math.round(n));

/* ---------------------------------------------------------------- motion helpers */

const reduced = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Animates a number from its previous value to `target` (ease-out). */
export function useCountUp(target: number, ms = 900) {
  const [v, setV] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (reduced()) return setV(target);
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      const e = 1 - Math.pow(1 - p, 3);
      setV(a + (target - a) * e);
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

/** True once the element has scrolled into view (charts animate when seen). */
function useInView<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    if (typeof IntersectionObserver === "undefined") return setSeen(true);
    const io = new IntersectionObserver(
      (es) => es.some((e) => e.isIntersecting) && (setSeen(true), io.disconnect()),
      { threshold: 0.15 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  return [ref, seen] as const;
}

/* ---------------------------------------------------------------- layout */

export function RangeTabs({
  value,
  onChange,
}: {
  value: AnalyticsRange;
  onChange: (r: AnalyticsRange) => void;
}) {
  const i = ANALYTICS_RANGES.indexOf(value);
  return (
    <div
      role="radiogroup"
      aria-label="Date range"
      className="relative grid grid-cols-4 rounded-xl border border-border bg-surface p-1"
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-1 left-1 w-[calc(25%-0.125rem)] rounded-lg bg-primary shadow-sm transition-transform duration-300 ease-[cubic-bezier(.2,.8,.2,1)]"
        style={{ transform: `translateX(${i * 100}%)` }}
      />
      {ANALYTICS_RANGES.map((r) => (
        <button
          key={r}
          type="button"
          role="radio"
          aria-checked={value === r}
          onClick={() => onChange(r)}
          className={cn(
            "relative z-10 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors",
            value === r ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {RANGE_LABEL[r]}
        </button>
      ))}
    </div>
  );
}

export function Panel({
  title,
  hint,
  children,
  className,
  delay = 0,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <section
      className={cn("card-surface an-rise min-w-0 p-4", className)}
      style={{ animationDelay: `${delay}ms` }}
      aria-label={title}
    >
      <h3 className="text-sm font-semibold">{title}</h3>
      {hint && <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

/* ---------------------------------------------------------------- KPI tile */

export function Delta({ k, invert = false }: { k: Kpi; invert?: boolean | undefined }) {
  const d = deltaPct(k);
  if (d === null)
    return <span className="text-[11px] font-semibold text-muted-foreground">new</span>;
  const flat = Math.abs(d) < 0.5;
  const good = flat ? null : invert ? d < 0 : d > 0;
  const Icon = flat ? Minus : d > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-bold",
        good === null
          ? "bg-muted text-muted-foreground"
          : good
            ? "bg-accent/12 text-accent"
            : "bg-destructive/10 text-destructive",
      )}
      title={`Previous period: ${k.previous.toLocaleString("en-US")}`}
    >
      <Icon className="size-3" aria-hidden="true" />
      {flat ? "0%" : `${Math.abs(d) >= 100 ? Math.round(Math.abs(d)) : Math.abs(d).toFixed(1)}%`}
      <span className="sr-only">
        {good === null ? "no change" : d > 0 ? "up" : "down"} vs previous period
      </span>
    </span>
  );
}

export function KpiTile({
  label,
  kpi,
  format = (n) => Math.round(n).toLocaleString("en-US"),
  icon,
  invert,
  spark,
  index = 0,
  note,
  badge,
}: {
  label: string;
  kpi: Kpi;
  format?: (n: number) => string;
  icon: ReactNode;
  invert?: boolean | undefined;
  spark?: number[];
  index?: number;
  note?: string;
  /** shown instead of the change vs previous period (for "right now" figures) */
  badge?: ReactNode;
}) {
  const v = useCountUp(kpi.value);
  return (
    <div
      className="card-surface an-rise relative min-w-0 overflow-hidden p-3.5"
      style={{ animationDelay: `${index * 55}ms` }}
      data-testid="kpi"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="grid size-8 place-items-center rounded-xl bg-primary-soft text-primary">
          {icon}
        </span>
        {badge ?? <Delta k={kpi} invert={invert} />}
      </div>
      <p className="mt-2.5 font-display text-xl font-semibold tabular-nums tracking-tight">
        {format(v)}
      </p>
      <p className="text-[11px] text-muted-foreground">{note ?? label}</p>
      {note && <span className="sr-only">{label}</span>}
      {spark && spark.length > 1 && <Sparkline values={spark} />}
    </div>
  );
}

function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(...values, 1);
  const pts = values
    .map((v, i) => `${(i / (values.length - 1)) * 100},${28 - (v / max) * 26}`)
    .join(" ");
  return (
    <svg
      viewBox="0 0 100 30"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-x-0 bottom-0 h-8 w-full text-primary opacity-25"
      aria-hidden="true"
    >
      <polyline
        points={pts}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
        className="an-draw"
        pathLength={1}
      />
    </svg>
  );
}

/* ---------------------------------------------------------------- tooltip */

function TipBox({
  title,
  rows,
}: {
  title: string;
  rows: { label: string; value: string; swatch?: string; dashed?: boolean }[];
}) {
  return (
    <div className="min-w-36 rounded-xl border border-border bg-surface px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-semibold">{title}</p>
      {rows.map((r) => (
        <div key={r.label} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            {r.swatch && (
              <i
                className={cn(
                  "inline-block h-0.5 w-3",
                  r.dashed && "border-t-2 border-dashed bg-transparent",
                )}
                style={r.dashed ? { borderColor: r.swatch } : { background: r.swatch }}
              />
            )}
            {r.label}
          </span>
          <span className="font-semibold tabular-nums text-foreground">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- trend (area) */

export function TrendChart({
  data,
  format,
  height = 220,
  name = "This period",
}: {
  data: SeriesPoint[];
  format: (n: number) => string;
  height?: number;
  name?: string;
}) {
  const id = useId().replace(/:/g, "");
  const [ref, seen] = useInView<HTMLDivElement>();
  const hasPrev = data.some((d) => d.previous > 0);
  return (
    <div ref={ref} className="text-primary">
      <div
        className="mb-2 flex flex-wrap gap-3 text-[11px] text-muted-foreground"
        aria-hidden="true"
      >
        <span className="flex items-center gap-1.5">
          <i className="inline-block h-0.5 w-4 bg-current text-primary" />
          {name}
        </span>
        {hasPrev && (
          <span className="flex items-center gap-1.5">
            <i
              className="inline-block w-4 border-t-2 border-dashed"
              style={{ borderColor: PREVIOUS }}
            />
            Previous period
          </span>
        )}
      </div>
      <div style={{ height }}>
        {seen && (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: -4 }}>
              <defs>
                <linearGradient id={`g-${id}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="currentColor" stopOpacity={0.28} />
                  <stop offset="100%" stopColor="currentColor" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.08} />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={false}
                minTickGap={24}
                tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={44}
                tickFormatter={(v: number) => compact(v)}
                tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
              />
              <Tooltip
                cursor={{ stroke: "currentColor", strokeOpacity: 0.25, strokeWidth: 1 }}
                content={({ active, payload }) =>
                  active && payload?.length ? (
                    <TipBox
                      title={String(payload[0]!.payload.label)}
                      rows={[
                        {
                          label: name,
                          value: format(Number(payload[0]!.payload.value)),
                          swatch: "currentColor",
                        },
                        ...(hasPrev
                          ? [
                              {
                                label: "Previous",
                                value: format(Number(payload[0]!.payload.previous)),
                                swatch: PREVIOUS,
                                dashed: true,
                              },
                            ]
                          : []),
                      ]}
                    />
                  ) : null
                }
              />
              {hasPrev && (
                <Line
                  type="monotone"
                  dataKey="previous"
                  stroke={PREVIOUS}
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  dot={false}
                  activeDot={false}
                  isAnimationActive={!reduced()}
                  animationDuration={900}
                />
              )}
              <Area
                type="monotone"
                dataKey="value"
                stroke="currentColor"
                strokeWidth={2}
                fill={`url(#g-${id})`}
                activeDot={{ r: 4, stroke: "var(--surface)", strokeWidth: 2 }}
                isAnimationActive={!reduced()}
                animationDuration={1100}
                animationEasing="ease-out"
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- columns */

export function ColumnChart({
  data,
  format,
  height = 180,
  name,
}: {
  data: SeriesPoint[];
  format: (n: number) => string;
  height?: number;
  name: string;
}) {
  const [ref, seen] = useInView<HTMLDivElement>();
  return (
    <div ref={ref} className="text-primary" style={{ height }}>
      {seen && (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 6, right: 6, bottom: 0, left: -4 }}
            barCategoryGap={data.length > 40 ? 1 : "18%"}
          >
            <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.08} />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              minTickGap={24}
              tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
            />
            <YAxis
              allowDecimals={false}
              tickLine={false}
              axisLine={false}
              width={40}
              tickFormatter={(v: number) => compact(v)}
              tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
            />
            <Tooltip
              cursor={{ fill: "currentColor", fillOpacity: 0.06 }}
              content={({ active, payload }) =>
                active && payload?.length ? (
                  <TipBox
                    title={String(payload[0]!.payload.label)}
                    rows={[
                      {
                        label: name,
                        value: format(Number(payload[0]!.payload.value)),
                        swatch: "currentColor",
                      },
                      { label: "Previous", value: format(Number(payload[0]!.payload.previous)) },
                    ]}
                  />
                ) : null
              }
            />
            <Bar
              dataKey="value"
              fill="currentColor"
              radius={[4, 4, 0, 0]}
              isAnimationActive={!reduced()}
              animationDuration={900}
            />
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}

/** Two or more series stacked per bucket (e.g. revenue streams), with a legend. */
export function StackedColumnChart({
  series,
  format,
  height = 200,
}: {
  series: { name: string; data: SeriesPoint[]; color: string }[];
  format: (n: number) => string;
  height?: number;
}) {
  const [ref, seen] = useInView<HTMLDivElement>();
  const rows = (series[0]?.data ?? []).map((p, i) => {
    const row: Record<string, string | number> = { label: p.label };
    series.forEach((s, j) => (row[`s${j}`] = s.data[i]?.value ?? 0));
    return row;
  });
  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        {series.map((s) => (
          <span key={s.name} className="inline-flex items-center gap-1.5">
            <i className="inline-block size-2.5 rounded-sm" style={{ background: s.color }} />
            {s.name}
          </span>
        ))}
      </div>
      <div ref={ref} style={{ height }}>
        {seen && (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={rows}
              margin={{ top: 6, right: 6, bottom: 0, left: -4 }}
              barCategoryGap={rows.length > 40 ? 1 : "18%"}
            >
              <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.08} />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={false}
                minTickGap={24}
                tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
              />
              <YAxis
                allowDecimals={false}
                tickLine={false}
                axisLine={false}
                width={40}
                tickFormatter={(v: number) => compact(v)}
                tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
              />
              <Tooltip
                cursor={{ fill: "currentColor", fillOpacity: 0.06 }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0]!.payload as Record<string, number | string>;
                  const vals = series.map((_, j) => Number(row[`s${j}`] ?? 0));
                  return (
                    <TipBox
                      title={String(row["label"])}
                      rows={[
                        ...series.map((s, j) => ({
                          label: s.name,
                          value: format(vals[j]!),
                          swatch: s.color,
                        })),
                        { label: "Total", value: format(vals.reduce((a, b) => a + b, 0)) },
                      ]}
                    />
                  );
                }}
              />
              {series.map((s, j) => (
                <Bar
                  key={s.name}
                  dataKey={`s${j}`}
                  stackId="a"
                  fill={s.color}
                  radius={j === series.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                  isAnimationActive={!reduced()}
                  animationDuration={900}
                  animationBegin={j * 150}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}

/** A small single-series line (e.g. cumulative followers). */
export function LineMini({
  data,
  name,
  height = 140,
}: {
  data: SeriesPoint[];
  name: string;
  height?: number;
}) {
  const [ref, seen] = useInView<HTMLDivElement>();
  return (
    <div ref={ref} className="text-primary" style={{ height }}>
      {seen && (
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 6, right: 8, bottom: 0, left: -18 }}>
            <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.08} />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              minTickGap={28}
              tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
            />
            <YAxis
              allowDecimals={false}
              tickLine={false}
              axisLine={false}
              width={36}
              tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
            />
            <Tooltip
              content={({ active, payload }) =>
                active && payload?.length ? (
                  <TipBox
                    title={String(payload[0]!.payload.label)}
                    rows={[
                      {
                        label: name,
                        value: String(payload[0]!.payload.value),
                        swatch: "currentColor",
                      },
                    ]}
                  />
                ) : null
              }
            />
            <Line
              type="monotone"
              dataKey="value"
              stroke="currentColor"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4 }}
              isAnimationActive={!reduced()}
              animationDuration={1000}
            />
          </LineChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- horizontal bars */

export function HBarList({
  items,
  format,
  extra,
  empty = "No data for this period yet.",
}: {
  items: Breakdown[];
  format: (n: number) => string;
  extra?: (b: Breakdown) => string;
  empty?: string;
}) {
  const [ref, seen] = useInView<HTMLUListElement>();
  const max = Math.max(...items.map((i) => i.value), 0);
  if (!items.length || max === 0)
    return <p className="py-6 text-center text-xs text-muted-foreground">{empty}</p>;
  return (
    <ul ref={ref} className="space-y-2.5">
      {items.map((b, i) => (
        <li
          key={b.key}
          className="group"
          title={`${b.label}: ${format(b.value)}${extra ? ` · ${extra(b)}` : ""}`}
        >
          <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
            <span className="truncate font-medium">{b.label}</span>
            <span className="shrink-0 tabular-nums">
              <b className="font-semibold">{format(b.value)}</b>
              {extra && <span className="text-muted-foreground"> · {extra(b)}</span>}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-700 ease-[cubic-bezier(.2,.8,.2,1)] group-hover:opacity-80"
              style={{
                width: seen ? `${Math.max(2, (b.value / max) * 100)}%` : "0%",
                transitionDelay: `${i * 70}ms`,
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/* ---------------------------------------------------------------- donut */

export function Donut({
  items,
  format,
  centerLabel,
}: {
  items: Breakdown[];
  format: (b: Breakdown) => string;
  centerLabel: string;
}) {
  const [ref, seen] = useInView<HTMLDivElement>();
  const total = items.reduce((n, b) => n + b.value, 0);
  const shown = useCountUp(seen ? total : 0);
  return (
    <div ref={ref} className="flex items-center gap-4">
      <div className="relative size-32 shrink-0">
        {seen && total > 0 && (
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={items}
                dataKey="value"
                nameKey="label"
                innerRadius="64%"
                outerRadius="100%"
                paddingAngle={2}
                stroke="var(--surface)"
                strokeWidth={2}
                startAngle={90}
                endAngle={-270}
                isAnimationActive={!reduced()}
                animationDuration={1000}
              >
                {items.map((b, i) => (
                  <Cell key={b.key} fill={CATEGORICAL[i % CATEGORICAL.length]} />
                ))}
              </Pie>
              <Tooltip
                content={({ active, payload }) =>
                  active && payload?.length ? (
                    <TipBox
                      title={String(payload[0]!.name)}
                      rows={[{ label: "Orders", value: format(payload[0]!.payload as Breakdown) }]}
                    />
                  ) : null
                }
              />
            </PieChart>
          </ResponsiveContainer>
        )}
        {total === 0 && <div className="size-full rounded-full border-[10px] border-muted" />}
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <span>
            <span className="block font-display text-lg font-semibold tabular-nums">
              {Math.round(shown)}
            </span>
            <span className="block text-[10px] text-muted-foreground">{centerLabel}</span>
          </span>
        </div>
      </div>
      <ul className="min-w-0 flex-1 space-y-2 text-xs">
        {items.map((b, i) => (
          <li key={b.key} className="flex items-center gap-2">
            <i
              className="size-2.5 shrink-0 rounded-sm"
              style={{ background: CATEGORICAL[i % CATEGORICAL.length] }}
            />
            <span className="min-w-0 flex-1 leading-tight">{b.label}</span>
            <span className="shrink-0 font-semibold tabular-nums">
              {total ? Math.round((b.value / total) * 100) : 0}%
            </span>
            <span className="w-20 shrink-0 text-right text-muted-foreground tabular-nums">
              {format(b)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------------------------------------------------------- heatmap */

const DAYS = ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri"];
const SLOTS = ["12a", "3a", "6a", "9a", "12p", "3p", "6p", "9p"];

export function HeatmapGrid({ data }: { data: Heatmap }) {
  const [ref, seen] = useInView<HTMLDivElement>();
  const max = Math.max(...data.flat(), 0);
  let best = { d: 0, s: 0, n: 0 };
  data.forEach((row, d) => row.forEach((n, s) => n > best.n && (best = { d, s, n })));
  return (
    <div ref={ref}>
      <div className="grid grid-cols-[2.25rem_repeat(8,minmax(0,1fr))] gap-1 text-[10px] text-muted-foreground">
        <span />
        {SLOTS.map((s) => (
          <span key={s} className="text-center">
            {s}
          </span>
        ))}
        {data.map((row, d) => (
          <div key={d} className="contents">
            <span className="flex items-center">{DAYS[d]}</span>
            {row.map((n, s) => (
              <span
                key={s}
                title={`${DAYS[d]} ${SLOTS[s]}–${SLOTS[(s + 1) % 8]}: ${n} order${n === 1 ? "" : "s"}`}
                className="h-6 rounded-[5px] bg-primary transition-[opacity,transform] duration-500 hover:scale-110 sm:h-7"
                style={{
                  opacity: seen ? (n === 0 ? 0.06 : 0.18 + (n / (max || 1)) * 0.82) : 0,
                  transitionDelay: `${(d * 8 + s) * 8}ms`,
                }}
              />
            ))}
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground">
        {best.n
          ? `Busiest: ${DAYS[best.d]} ${SLOTS[best.s]}–${SLOTS[(best.s + 1) % 8]} (${best.n} order${best.n === 1 ? "" : "s"}).`
          : "No orders in this period yet."}{" "}
        Darker = more orders. Bangladesh time.
      </p>
    </div>
  );
}

/** Plain table view of a series (accessibility / exact numbers). */
export function SeriesTable({
  data,
  format,
  name,
}: {
  data: SeriesPoint[];
  format: (n: number) => string;
  name: string;
}) {
  return (
    <details className="mt-2 text-xs">
      <summary className="cursor-pointer font-semibold text-primary">Show as table</summary>
      <div className="mt-2 max-h-56 overflow-auto rounded-lg border border-border">
        <table className="w-full">
          <thead className="sticky top-0 bg-muted text-muted-foreground">
            <tr>
              <th className="px-2 py-1 text-left font-medium">Date</th>
              <th className="px-2 py-1 text-right font-medium">{name}</th>
              <th className="px-2 py-1 text-right font-medium">Previous</th>
            </tr>
          </thead>
          <tbody>
            {data.map((p) => (
              <tr key={p.key} className="border-t border-border">
                <td className="px-2 py-1">{p.label}</td>
                <td className="px-2 py-1 text-right tabular-nums">{format(p.value)}</td>
                <td className="px-2 py-1 text-right tabular-nums text-muted-foreground">
                  {format(p.previous)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
