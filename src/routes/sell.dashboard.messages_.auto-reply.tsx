import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { SellerShell } from "@/components/seller/SellerShell";
import { AutoReplySettings } from "@/components/seller/AutoReplySettings";

export const Route = createFileRoute("/sell/dashboard/messages_/auto-reply")({
  head: () => ({
    meta: [{ title: "Auto-Reply — CampusCart Seller" }, { name: "robots", content: "noindex" }],
  }),
  component: AutoReplyPage,
});

function AutoReplyPage() {
  return (
    <SellerShell title="Auto-Reply">
      <Link
        to="/sell/dashboard/messages"
        className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> Messages
      </Link>
      <AutoReplySettings />
    </SellerShell>
  );
}
