import { useEffect } from "react";
import { createFileRoute, Outlet, useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { useSellerAccount } from "@/lib/seller";
import { NOINDEX } from "@/lib/seo";

export const Route = createFileRoute("/sell/dashboard")({
  ssr: false,
  // A seller's private pages: every dashboard page below inherits this.
  head: () => ({ meta: [NOINDEX] }),
  component: SellerDashboardLayout,
});

/**
 * Published stores use the dashboard; so does a store waiting for review (the seller sets
 * it up and adds products, all hidden from buyers until an admin approves it), and a
 * store unpublished only for an unpaid platform fee, so the seller can see orders and pay.
 */
const canUseDashboard = (store: { status: string; fee_suspension?: unknown }) =>
  store.status === "approved" ||
  store.status === "pending" ||
  (store.status === "suspended" && !!store.fee_suspension);

function SellerDashboardLayout() {
  const navigate = useNavigate();
  const { user, seller, store, isLoading, authLoading } = useSellerAccount();

  useEffect(() => {
    if (authLoading || isLoading) return;
    if (!user) void navigate({ to: "/sell/login", replace: true });
    else if (!seller || !store) void navigate({ to: "/sell/register", replace: true });
    else if (!canUseDashboard(store)) void navigate({ to: "/sell/status", replace: true });
  }, [authLoading, isLoading, user, seller, store, navigate]);

  if (authLoading || isLoading || !store || !canUseDashboard(store)) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2 className="size-6 animate-spin text-primary" />
      </div>
    );
  }

  return <Outlet />;
}
