/**
 * Platform-wide configuration for CampusCart.
 * Keep operational values here so they are changed in one place.
 */

/** Admin WhatsApp number used for student verification (international format, digits only). */
export const ADMIN_WHATSAPP_NUMBER = "8801883240405";

export function adminWhatsAppLink(message: string): string {
  return `https://wa.me/${ADMIN_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

/** "+880 1883-240405" from "8801883240405". */
export function formatBdNumber(digits: string): string {
  const local = digits.replace(/^880/, "");
  return local.length === 10 ? `+880 ${local.slice(0, 4)}-${local.slice(4)}` : `+${digits}`;
}
