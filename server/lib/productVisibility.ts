import type { Prisma, ProductDoc } from "./db";

/**
 * Admin-hidden products are out of every buyer-facing read: lists, store counts, reviews,
 * search, events, chat, featuring, promotions and checkout. Add this to those filters
 * (inside an `AND` list: it is an `OR`). A NULL moderation is visible, and SQL's
 * `<> 'hidden'` alone would leave those rows out.
 */
export const NOT_HIDDEN = {
  OR: [{ moderation: null }, { moderation: { not: "hidden" } }],
} satisfies Prisma.ProductWhereInput;

export const isHiddenProduct = (p: Pick<ProductDoc, "moderation">) => p.moderation === "hidden";

/** Public payloads never carry the moderation fields (they are for the seller and admins). */
export function withoutModeration<T extends Partial<ProductDoc>>(
  p: T,
): Omit<T, "moderation" | "moderation_reason" | "moderated_at"> {
  const {
    moderation: _m,
    moderation_reason: _r,
    moderated_at: _a,
    ...rest
  } = p as T & Pick<ProductDoc, "moderation" | "moderation_reason" | "moderated_at">;
  return rest;
}
