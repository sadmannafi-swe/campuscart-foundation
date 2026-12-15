/**
 * Marketplace contact details and social media accounts, edited by Admins and Moderators
 * in the console (Marketplace Contact & Social Settings) and shown on the site: footer,
 * Help & contact, seller help. Stored in MongoDB (site_config "marketplace_contact"), so
 * a change shows at once, with no deploy. Validation here is shared by the API (which
 * enforces it) and the console form (which shows the same messages before saving).
 */

export const SOCIAL_PLATFORMS = [
  "facebook",
  "instagram",
  "youtube",
  "linkedin",
  "tiktok",
  "x",
  "other",
] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export const SOCIAL_PLATFORM_LABELS: Record<SocialPlatform, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  youtube: "YouTube",
  linkedin: "LinkedIn",
  tiktok: "TikTok",
  x: "X (Twitter)",
  other: "Other",
};

/** The web addresses each known platform's pages live on ("other": any https site). */
const PLATFORM_HOSTS: Record<Exclude<SocialPlatform, "other">, string[]> = {
  facebook: ["facebook.com", "fb.com", "fb.me"],
  instagram: ["instagram.com"],
  youtube: ["youtube.com", "youtu.be"],
  linkedin: ["linkedin.com"],
  tiktok: ["tiktok.com"],
  x: ["x.com", "twitter.com"],
};

export interface SocialLink {
  id: string;
  platform: SocialPlatform;
  /** The platform's name for "other" (e.g. "Threads"), or a display label / @username. */
  label: string | null;
  url: string;
  active: boolean;
}

export interface MarketplaceContact {
  /** Phone numbers in international form, "+8801883240405". */
  support_phone: string | null;
  emergency_phone: string | null;
  whatsapp: string | null;
  support_email: string | null;
  social: SocialLink[];
  updated_at: string | null;
}

/** What the public site receives: only active accounts. */
export type PublicMarketplaceContact = Omit<MarketplaceContact, "updated_at">;

export const SOCIAL_LINKS_MAX = 12;
const LABEL_MAX = 60;
const URL_MAX = 300;
const EMAIL_MAX = 120;

/**
 * Until an Admin or Moderator saves the settings: the support WhatsApp number the site
 * has always shown (src/config/platform.ts before this setting existed). Nothing else
 * is assumed.
 */
export const DEFAULT_MARKETPLACE_CONTACT: MarketplaceContact = {
  support_phone: null,
  emergency_phone: null,
  whatsapp: "+8801883240405",
  support_email: null,
  social: [],
  updated_at: null,
};

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/**
 * A phone number in international form, or an error. Bangladeshi numbers may be typed
 * as 01XXXXXXXXX, 8801XXXXXXXXX or +880 1XXX-XXXXXX (landlines: 0 + area code); other
 * countries need the + and country code. Empty means "not set".
 */
export function normalizePhone(raw: string, field: string): Result<string | null> {
  const typed = raw.trim();
  if (!typed) return { ok: true, value: null };
  if (!/^[+\d\s\-().]+$/.test(typed))
    return { ok: false, error: `${field}: use digits only, e.g. 01XXXXXXXXX.` };
  const plus = typed.startsWith("+");
  const digits = typed.replace(/\D/g, "");
  if (/^01[3-9]\d{8}$/.test(digits)) return { ok: true, value: `+880${digits.slice(1)}` };
  if (/^8801[3-9]\d{8}$/.test(digits)) return { ok: true, value: `+${digits}` };
  if (!plus && /^0[2-9]\d{6,9}$/.test(digits)) return { ok: true, value: `+880${digits.slice(1)}` };
  if (plus && !digits.startsWith("880") && /^[1-9]\d{7,14}$/.test(digits))
    return { ok: true, value: `+${digits}` };
  return {
    ok: false,
    error: `${field}: enter a valid number, e.g. 01XXXXXXXXX (11 digits) or +country code.`,
  };
}

/** "+880 1883-240405" for a Bangladeshi mobile, else the stored form. */
export function formatPhone(value: string): string {
  const m = /^\+880(1\d{3})(\d{6})$/.exec(value);
  return m ? `+880 ${m[1]}-${m[2]}` : value;
}

/** wa.me address of a WhatsApp number in international form. */
export const whatsAppLink = (number: string, message?: string) =>
  `https://wa.me/${number.replace(/\D/g, "")}${message ? `?text=${encodeURIComponent(message)}` : ""}`;

export function normalizeEmail(raw: string): Result<string | null> {
  const v = raw.trim().toLowerCase();
  if (!v) return { ok: true, value: null };
  if (v.length > EMAIL_MAX || !/^[^\s@<>()",;]+@[^\s@<>()",;]+\.[a-z]{2,}$/.test(v))
    return { ok: false, error: "Support email: enter a valid address, e.g. help@example.com." };
  return { ok: true, value: v };
}

/** A social profile address: https only, and on the platform's own site. */
export function normalizeSocialUrl(raw: string, platform: SocialPlatform): Result<string> {
  const name = SOCIAL_PLATFORM_LABELS[platform];
  const typed = raw.trim();
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:/i.test(typed) ? typed : `https://${typed}`);
  } catch {
    return { ok: false, error: `${name}: enter the full page address (https://…).` };
  }
  if (url.protocol !== "https:")
    return { ok: false, error: `${name}: the address must start with https://.` };
  if (url.username || url.password || typed.length > URL_MAX || !url.hostname.includes("."))
    return { ok: false, error: `${name}: enter a valid page address.` };
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (platform !== "other") {
    const hosts = PLATFORM_HOSTS[platform];
    if (!hosts.some((h) => host === h || host.endsWith(`.${h}`)))
      return { ok: false, error: `${name}: the address must be on ${hosts[0]}.` };
    if (url.pathname === "/" || url.pathname === "")
      return { ok: false, error: `${name}: link to your page, not the platform's home page.` };
  }
  return { ok: true, value: url.toString() };
}

export interface ContactInput {
  support_phone: string;
  emergency_phone: string;
  whatsapp: string;
  support_email: string;
  social: Array<{
    id?: string;
    platform: SocialPlatform;
    label: string;
    url: string;
    active: boolean;
  }>;
}

/** Checks and normalizes a whole settings form; the first problem is the error. */
export function validateContact(
  input: ContactInput,
  newId: () => string,
): Result<Omit<MarketplaceContact, "updated_at">> {
  const support = normalizePhone(input.support_phone, "Customer support phone");
  if (!support.ok) return support;
  const emergency = normalizePhone(input.emergency_phone, "Emergency contact");
  if (!emergency.ok) return emergency;
  const whatsapp = normalizePhone(input.whatsapp, "WhatsApp");
  if (!whatsapp.ok) return whatsapp;
  const email = normalizeEmail(input.support_email);
  if (!email.ok) return email;
  if (input.social.length > SOCIAL_LINKS_MAX)
    return { ok: false, error: `Up to ${SOCIAL_LINKS_MAX} social media accounts.` };
  const social: SocialLink[] = [];
  const seen = new Set<string>();
  for (const s of input.social) {
    if (!SOCIAL_PLATFORMS.includes(s.platform))
      return { ok: false, error: "Choose a platform for every account." };
    const label = s.label.trim().replace(/\s+/g, " ");
    if (label.length > LABEL_MAX)
      return { ok: false, error: `Display labels are up to ${LABEL_MAX} characters.` };
    if (/[<>]/.test(label)) return { ok: false, error: "Display labels can't contain < or >." };
    if (s.platform === "other" && !label)
      return { ok: false, error: "Name the platform of each “Other” account." };
    const url = normalizeSocialUrl(s.url, s.platform);
    if (!url.ok) return url;
    if (seen.has(url.value)) return { ok: false, error: "The same page is listed twice." };
    seen.add(url.value);
    const id = s.id && /^[\w-]{1,40}$/.test(s.id) ? s.id : newId();
    social.push({
      id,
      platform: s.platform,
      label: label || null,
      url: url.value,
      active: !!s.active,
    });
  }
  return {
    ok: true,
    value: {
      support_phone: support.value,
      emergency_phone: emergency.value,
      whatsapp: whatsapp.value,
      support_email: email.value,
      social,
    },
  };
}

/** The settings as the public site gets them: inactive accounts left out. */
export const publicContact = (c: MarketplaceContact): PublicMarketplaceContact => ({
  support_phone: c.support_phone,
  emergency_phone: c.emergency_phone,
  whatsapp: c.whatsapp,
  support_email: c.support_email,
  social: c.social.filter((s) => s.active),
});
