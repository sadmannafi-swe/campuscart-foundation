import { findSubcategory, subcategoriesOf } from "@shared/categoryTree";

/** A listing's subcategory and item type as the forms hold them ("" = not chosen). */
export interface HierarchyValue {
  subcategory: string;
  item_type: string;
}

/** The client-side check that mirrors the API's (the API checks again). */
export function hierarchyProblem(category: string, v: HierarchyValue): string | null {
  if (subcategoriesOf(category).length === 0) return null;
  const sub = findSubcategory(category, v.subcategory);
  if (!sub) return "Pick a subcategory.";
  if (!sub.items.some((i) => i.slug === v.item_type)) return "Pick the type of item.";
  return null;
}
