import { Mail, MessageCircle, Phone, Siren } from "lucide-react";
import { formatPhone, whatsAppLink } from "@shared/siteContact";
import { Button } from "@/components/ui/button";
import { useMarketplaceContact } from "@/lib/siteContact";

/**
 * CampusCart's support contacts, as Admins and Moderators set them in the console:
 * WhatsApp (a button with the number written out), support phone, emergency number and
 * e-mail. Only what has been filled in is shown.
 */
export function SupportContact({ message }: { message: string }) {
  const c = useMarketplaceContact();
  const rows = [
    c.support_phone && {
      icon: Phone,
      label: "Customer support",
      value: formatPhone(c.support_phone),
      href: `tel:${c.support_phone}`,
    },
    c.emergency_phone && {
      icon: Siren,
      label: "Emergency contact",
      value: formatPhone(c.emergency_phone),
      href: `tel:${c.emergency_phone}`,
    },
    c.support_email && {
      icon: Mail,
      label: "Email",
      value: c.support_email,
      href: `mailto:${c.support_email}`,
    },
  ].filter((r): r is Exclude<typeof r, null | "" | undefined> => !!r);
  if (!c.whatsapp && rows.length === 0) return null;
  return (
    <div className="card-surface space-y-3 p-4" data-testid="support-contact">
      {c.whatsapp && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-medium">CampusCart support on WhatsApp</p>
            <p className="text-sm text-muted-foreground tabular-nums">{formatPhone(c.whatsapp)}</p>
          </div>
          <Button asChild className="bg-[#075E54] text-white hover:bg-[#075E54]/90">
            <a href={whatsAppLink(c.whatsapp, message)} target="_blank" rel="noreferrer noopener">
              <MessageCircle className="mr-2 size-4" aria-hidden="true" />
              Message on WhatsApp
            </a>
          </Button>
        </div>
      )}
      {rows.length > 0 && (
        <ul className="grid gap-2 border-t border-border pt-3 text-sm sm:grid-cols-2">
          {rows.map(({ icon: Icon, label, value, href }) => (
            <li key={label} className="flex items-center gap-2.5">
              <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="text-muted-foreground">{label}:</span>
              <a href={href} className="font-medium tabular-nums text-primary hover:underline">
                {value}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
