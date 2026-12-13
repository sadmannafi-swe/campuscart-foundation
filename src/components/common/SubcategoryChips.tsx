import { findSubcategory, subcategoriesOf } from "@shared/categoryTree";
import { cn } from "@/lib/utils";

const chip = (on: boolean) =>
  cn(
    "shrink-0 cursor-pointer rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
    on
      ? "border-primary bg-primary-soft text-primary"
      : "border-border bg-surface text-muted-foreground hover:border-primary/40 hover:text-foreground",
  );

/**
 * Subcategory, then item-type, filter chips for a category that has them (Home &
 * Living). Used by both the Marketplace and Pre-Owned listings, which share one tree.
 */
export function SubcategoryChips({
  category,
  sub,
  item,
  onChange,
  className,
}: {
  category: string;
  sub: string | undefined;
  item: string | undefined;
  onChange: (next: { sub: string | undefined; item: string | undefined }) => void;
  className?: string;
}) {
  const subs = subcategoriesOf(category);
  if (subs.length === 0) return null;
  const active = findSubcategory(category, sub);
  return (
    <div className={cn("space-y-2", className)}>
      <div
        className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
        role="group"
        aria-label="Subcategory"
      >
        <button
          type="button"
          aria-pressed={!active}
          className={chip(!active)}
          onClick={() => onChange({ sub: undefined, item: undefined })}
        >
          All
        </button>
        {subs.map((s) => (
          <button
            key={s.slug}
            type="button"
            aria-pressed={active?.slug === s.slug}
            className={chip(active?.slug === s.slug)}
            onClick={() => onChange({ sub: s.slug, item: undefined })}
          >
            {s.name}
          </button>
        ))}
      </div>
      {active && (
        <div
          className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
          role="group"
          aria-label={`${active.name} items`}
        >
          <button
            type="button"
            aria-pressed={!item}
            className={chip(!item)}
            onClick={() => onChange({ sub: active.slug, item: undefined })}
          >
            All {active.name}
          </button>
          {active.items.map((i) => (
            <button
              key={i.slug}
              type="button"
              aria-pressed={item === i.slug}
              className={chip(item === i.slug)}
              onClick={() => onChange({ sub: active.slug, item: i.slug })}
            >
              {i.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
