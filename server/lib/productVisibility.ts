import type { ProductDoc } from "./db";

/**
 * Admin-hidden products are out of every buyer-facing read: lists, store counts, reviews,
 * search, events, chat, featuring, promotions and checkout. Add this to those filters.
 */
export const NOT_HIDDEN = { moderation: { $ne: "hidden" as const } };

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
