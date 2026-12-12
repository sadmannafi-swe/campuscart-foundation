/**
 * A store's public contact details and social links. Every field is optional and only
 * what the seller filled in is shown on the store page. These are details the seller
 * chose to publish; the private contact number from registration is never shown.
 */

export const SOCIAL_KINDS = ["facebook", "instagram", "website", "youtube"] as const;
export type SocialKind = (typeof SOCIAL_KINDS)[number];

export const SOCIAL_LABEL: Record<SocialKind, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  website: "Website",
  youtube: "YouTube",
};

export const MAX_OTHER_LINKS = 5;
export const LINK_LABEL_MAX = 30;
export const URL_MAX = 200;

export interface OtherLink {
  label: string;
  url: string;
}

export interface StoreContactLinks {
  /** Public phone number for buyers to call. */
  phone?: string | null;
  facebook?: string | null;
  instagram?: string | null;
  website?: string | null;
  youtube?: string | null;
  others?: OtherLink[];
}

/** Hosts each social link must point to (subdomains such as m.facebook.com included). */
const SOCIAL_HOSTS: Partial<Record<SocialKind, string[]>> = {
  facebook: ["facebook.com", "fb.com", "fb.me"],
  instagram: ["instagram.com", "instagr.am"],
  youtube: ["youtube.com", "youtu.be"],
};

/** "01712-345 678" → "01712345678"; "+8801712345678" kept. Null when not a phone number. */
export function normalizePhone(input: string): string | null {
  const s = input.trim().replace(/[\s().-]/g, "");
  if (!s) return null;
  return /^\+?\d{6,15}$/.test(s) ? s : null;
}

/**
 * A safe public link: http(s) only, with a real host, no credentials. "fb.com/shop" gets
 * https:// added. Null when invalid or (for a social kind) on the wrong site.
 */
export function normalizeUrl(input: string, kind?: SocialKind): string | null {
  const raw = input.trim();
  if (!raw || raw.length > URL_MAX) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) return null;
  const allowed = kind ? SOCIAL_HOSTS[kind] : undefined;
  if (allowed && !allowed.some((h) => host === h || host.endsWith(`.${h}`))) return null;
  return url.toString();
}

/** Only the filled-in links, in display order (for the store page). */
export function visibleLinks(
  links: StoreContactLinks | null | undefined,
): { kind: SocialKind | "other"; label: string; url: string }[] {
  if (!links) return [];
  const out: { kind: SocialKind | "other"; label: string; url: string }[] = [];
  for (const k of SOCIAL_KINDS) {
    const url = links[k];
    if (url) out.push({ kind: k, label: SOCIAL_LABEL[k], url });
  }
  for (const o of links.others ?? [])
    if (o.url) out.push({ kind: "other", label: o.label, url: o.url });
  return out;
}
