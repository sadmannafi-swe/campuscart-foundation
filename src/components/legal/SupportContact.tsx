import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ADMIN_WHATSAPP_NUMBER, adminWhatsAppLink, formatBdNumber } from "@/config/platform";

/** The CampusCart support WhatsApp, as a button with the number written out. */
export function SupportContact({ message }: { message: string }) {
  return (
    <div className="card-surface flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="font-medium">CampusCart support on WhatsApp</p>
        <p className="text-sm text-muted-foreground tabular-nums">
          {formatBdNumber(ADMIN_WHATSAPP_NUMBER)}
        </p>
      </div>
      <Button asChild className="bg-[#075E54] text-white hover:bg-[#075E54]/90">
        <a href={adminWhatsAppLink(message)} target="_blank" rel="noreferrer noopener">
          <MessageCircle className="mr-2 size-4" aria-hidden="true" />
          Message on WhatsApp
        </a>
      </Button>
    </div>
  );
}
