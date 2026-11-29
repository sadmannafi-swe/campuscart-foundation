import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { FIRST_MONTH, MONTH_NAMES, addMonth, dhakaMonthKey } from "@/lib/months";

/**
 * Month + Year selectors with previous/next arrows. Years run from the launch year
 * to next year; any month can be picked (the server says what applies to it).
 */
export function MonthPicker({
  value,
  onChange,
  idPrefix,
  className,
}: {
  value: string;
  onChange: (key: string) => void;
  idPrefix: string;
  className?: string;
}) {
  const [y, m] = value.split("-").map(Number) as [number, number];
  const lastYear = Number(dhakaMonthKey().slice(0, 4)) + 1;
  const years: number[] = [];
  for (let yr = Number(FIRST_MONTH.slice(0, 4)); yr <= Math.max(lastYear, y); yr++) years.push(yr);
  const set = (yr: number, mo: number) => onChange(`${yr}-${String(mo).padStart(2, "0")}`);
  const canPrev = value > FIRST_MONTH;
  const canNext = value < `${lastYear}-12`;
  const select =
    "h-10 min-w-0 rounded-xl border border-border bg-surface px-2.5 text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      <button
        type="button"
        aria-label="Previous month"
        disabled={!canPrev}
        onClick={() => onChange(addMonth(value, -1))}
        className="grid size-10 shrink-0 place-items-center rounded-xl border border-border bg-surface text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
      </button>
      <label htmlFor={`${idPrefix}-month`} className="sr-only">
        Month
      </label>
      <select
        id={`${idPrefix}-month`}
        value={m}
        onChange={(e) => set(y, Number(e.target.value))}
        className={cn(select, "flex-1")}
      >
        {MONTH_NAMES.map((name, i) => (
          <option key={name} value={i + 1}>
            {name}
          </option>
        ))}
      </select>
      <label htmlFor={`${idPrefix}-year`} className="sr-only">
        Year
      </label>
      <select
        id={`${idPrefix}-year`}
        value={y}
        onChange={(e) => set(Number(e.target.value), m)}
        className={cn(select, "w-[5.5rem]")}
      >
        {years.map((yr) => (
          <option key={yr} value={yr}>
            {yr}
          </option>
        ))}
      </select>
      <button
        type="button"
        aria-label="Next month"
        disabled={!canNext}
        onClick={() => onChange(addMonth(value, 1))}
        className="grid size-10 shrink-0 place-items-center rounded-xl border border-border bg-surface text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
      >
        <ChevronRight className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
