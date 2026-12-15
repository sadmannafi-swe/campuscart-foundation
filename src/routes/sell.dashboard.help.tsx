import { createFileRoute } from "@tanstack/react-router";
import { SellerShell } from "@/components/seller/SellerShell";
import { SupportContact } from "@/components/legal/SupportContact";

export const Route = createFileRoute("/sell/dashboard/help")({
  component: SellerHelp,
});

function SellerHelp() {
  return (
    <SellerShell title="Help & Support">
      <div className="card-surface space-y-3 p-4">
        <h2 className="text-base font-semibold">Need a hand?</h2>
        <p className="text-sm text-muted-foreground">
          The CampusCart admin team can help with verification, store settings, product listings and
          order issues.
        </p>
        <SupportContact message="Hi CampusCart admin, I need help with my seller account." />
      </div>
    </SellerShell>
  );
}
