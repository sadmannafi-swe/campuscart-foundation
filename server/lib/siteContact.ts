/** Reading and saving the marketplace contact & social settings (shared/siteContact.ts). */
import { randomUUID } from "node:crypto";
import {
  DEFAULT_MARKETPLACE_CONTACT,
  validateContact,
  type ContactInput,
  type MarketplaceContact,
} from "../../shared/siteContact";
import { col } from "./db";
import { badRequest } from "./http";

export const CONTACT_CONFIG_ID = "marketplace_contact";

/** The saved settings, or the defaults until someone saves them. */
export async function loadMarketplaceContact(): Promise<MarketplaceContact> {
  const doc = await col.siteConfig().findOne({ _id: CONTACT_CONFIG_ID });
  if (!doc?.contact) return DEFAULT_MARKETPLACE_CONTACT;
  return { ...doc.contact, updated_at: doc.updated_at.toISOString() };
}

/** Validates (400 with the first problem) and saves the whole form. */
export async function saveMarketplaceContact(
  input: ContactInput,
  userId: string,
): Promise<MarketplaceContact> {
  const v = validateContact(input, () => randomUUID().slice(0, 12));
  if (!v.ok) throw badRequest(v.error);
  const now = new Date();
  await col
    .siteConfig()
    .updateOne(
      { _id: CONTACT_CONFIG_ID },
      { $set: { contact: v.value, updated_at: now, updated_by: userId } },
      { upsert: true },
    );
  return { ...v.value, updated_at: now.toISOString() };
}
