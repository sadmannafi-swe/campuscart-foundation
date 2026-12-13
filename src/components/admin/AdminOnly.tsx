import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useStaffRole } from "@/lib/roles";

/**
 * Admin-only console pages (payments, Administrative Roles). Moderators see a notice;
 * the API refuses these requests for them too — this only decides what to show.
 */
export function AdminOnly({ children }: { children: ReactNode }) {
  if (useStaffRole() === "admin") return <>{children}</>;
  return (
    <div className="grid min-h-screen place-items-center px-4">
      <div className="card-surface max-w-sm p-6 text-center">
        <ShieldAlert className="mx-auto size-10 text-muted-foreground" aria-hidden="true" />
        <h1 className="mt-3 text-base font-semibold">Admins only</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          This part of the console is for Admins. Moderators can use the rest of it.
        </p>
        <Button asChild className="mt-4 w-full">
          <Link to="/ccadmingo">Back to the console</Link>
        </Button>
      </div>
    </div>
  );
}
