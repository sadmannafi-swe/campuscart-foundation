import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Facebook, Globe, Instagram, Link2, MessageCircle, Phone, Youtube } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { openStoreChat } from "@/lib/chat";
import { visibleLinks, type StoreContactLinks } from "@shared/storeContact";
import { formatWhatsApp, whatsAppLink } from "@shared/sellerPayments";

const ICONS = {
  facebook: Facebook,
  instagram: Instagram,
  website: Globe,
  youtube: Youtube,
  other: Link2,
} as const;

/**
 * Message Seller plus whatever contact details the seller chose to publish: phone,
 * WhatsApp and social links. Nothing is shown for a field the seller left empty.
 */
export function StoreContact({
  storeId,
  storeName,
  links,
  whatsapp,
  ownStore,
}: {
  storeId: string;
  storeName: string;
  links: StoreContactLinks | null | undefined;
  whatsapp: string | null | undefined;
  ownStore: boolean;
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [opening, setOpening] = useState(false);
  const social = visibleLinks(links);
  const phone = links?.phone ?? null;

  async function message() {
    if (!user) {
      void navigate({ to: "/auth", search: { mode: "login" } });
      return;
    }
    setOpening(true);
    try {
      const conversationId = await openStoreChat(storeId);
      void navigate({ to: "/chat/$conversationId", params: { conversationId } });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't open the chat");
    } finally {
      setOpening(false);
    }
  }

  const chip =
    "inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-semibold transition-colors hover:border-primary/50 hover:text-primary";

  return (
    <div className="mt-5 space-y-3" data-testid="store-contact">
      <div className="flex flex-wrap gap-2">
        {!ownStore && (
          <Button onClick={() => void message()} disabled={opening} className="gap-1.5">
            <MessageCircle className="size-4" aria-hidden="true" />
            Message Seller
          </Button>
        )}
        {whatsapp && (
          <a
            href={whatsAppLink(whatsapp, `Hello ${storeName}! I found your store on CampusCart.`)}
            target="_blank"
            rel="noopener noreferrer"
            className={chip}
            aria-label={`WhatsApp ${formatWhatsApp(whatsapp)}`}
          >
            <MessageCircle className="size-4 text-[#25D366]" aria-hidden="true" />
            WhatsApp
          </a>
        )}
        {phone && (
          <a href={`tel:${phone}`} className={chip} aria-label={`Call ${phone}`}>
            <Phone className="size-4" aria-hidden="true" />
            <span className="tabular-nums">{phone}</span>
          </a>
        )}
      </div>
      {social.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Store links">
          {social.map((l) => {
            const Icon = ICONS[l.kind];
            return (
              <li key={`${l.kind}-${l.url}`}>
                <a href={l.url} target="_blank" rel="noopener noreferrer nofollow" className={chip}>
                  <Icon className="size-4" aria-hidden="true" />
                  {l.label}
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
