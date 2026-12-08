import { checkCustomCategory } from "../../shared/categories";
import { badRequest } from "./http";

/**
 * The custom name stored with a category: checked and required when the category is the
 * "Others" one (`otherValue`), null for every listed category. Throws a 400 saying what
 * to change.
 */
export function customCategoryName(
  category: string,
  name: string | null | undefined,
  otherValue: string,
  listed: readonly string[],
): string | null {
  if (category !== otherValue) return null;
  const check = checkCustomCategory(name ?? "", listed);
  if ("error" in check) throw badRequest(check.error);
  return check.value;
}
