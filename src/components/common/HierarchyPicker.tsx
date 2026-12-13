import { Label } from "@/components/ui/label";
import { findSubcategory, subcategoriesOf } from "@shared/categoryTree";
import { cn } from "@/lib/utils";
import type { HierarchyValue } from "@/lib/hierarchy";

const selectClass =
  "h-10 w-full rounded-[10px] border border-input bg-surface px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Subcategory and item-type pickers for a main category that has them (Home & Living).
 * Renders nothing for a category without subcategories. Marketplace and Pre-Owned use
 * the same tree (shared/categoryTree.ts), so both always offer the same choices.
 */
export function HierarchyPicker({
  category,
  value,
  onChange,
  idPrefix,
  className,
}: {
  /** The main category slug (e.g. "home-living"). */
  category: string;
  value: HierarchyValue;
  onChange: (v: HierarchyValue) => void;
  idPrefix: string;
  className?: string;
}) {
  const subs = subcategoriesOf(category);
  if (subs.length === 0) return null;
  const sub = findSubcategory(category, value.subcategory);
  return (
    <div className={cn("grid gap-3 sm:grid-cols-2", className)}>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-sub`}>Subcategory</Label>
        <select
          id={`${idPrefix}-sub`}
          value={sub ? sub.slug : ""}
          onChange={(e) => onChange({ subcategory: e.target.value, item_type: "" })}
          className={selectClass}
          required
        >
          <option value="" disabled>
            Choose a subcategory
          </option>
          {subs.map((s) => (
            <option key={s.slug} value={s.slug}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-item`}>Type of item</Label>
        <select
          id={`${idPrefix}-item`}
          value={sub?.items.some((i) => i.slug === value.item_type) ? value.item_type : ""}
          onChange={(e) => onChange({ subcategory: value.subcategory, item_type: e.target.value })}
          className={selectClass}
          disabled={!sub}
          required
        >
          <option value="" disabled>
            {sub ? "Choose the type" : "Pick a subcategory first"}
          </option>
          {sub?.items.map((i) => (
            <option key={i.slug} value={i.slug}>
              {i.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
