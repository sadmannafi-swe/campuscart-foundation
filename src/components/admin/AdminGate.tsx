import { useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { StaffRoleContext, useDashboardRole } from "@/lib/roles";
import { AccountSwitching } from "@/components/layout/SwitchAccount";
import type { StaffRole } from "@shared/roles";
import { StaffProfileForm } from "@/components/admin/StaffProfileForm";
import { AdminShell } from "@/components/admin/AdminShell";

/** Where anyone who is not a signed-in admin is sent from a console page. */
export const ADMIN_DENIED_REDIRECT = "/";

/**
 * Renders its children only for a CampusCart Admin or Moderator (checked by the server on every
 * request too — this only decides what to show). Used by every admin page.
 *
 * Visitors and signed-in buyers or sellers go to the home page: the console does not
 * offer a login of its own (admins sign in through the normal login first). Admin
 * actions need a sign-in from the last 12 hours; an admin with an older session gets
 * a "sign in again" prompt (the server only says so to accounts that are admins).
 */
export function AdminGate({ children }: { children: ReactNode }) {
  const { user, loading, signOut } = useAuth();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);
  const access = useQuery({
    queryKey: ["admin-access", user?.id],
    enabled: !!user,
    retry: false,
    queryFn: () =>
      api<{ isAdmin: boolean; role?: StaffRole; profile_required?: boolean }>("/admin/access"),
  });
  // The console is the Admin/Moderator account type: the session takes it on entry.
  const staffRole = access.data?.isAdmin ? (access.data.role ?? "admin") : null;
  const roleReady = useDashboardRole(staffRole);

  if (loading || (user && access.isLoading)) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2 className="size-6 animate-spin text-primary" aria-label="Loading" />
      </div>
    );
  }

  const reauth = access.error instanceof ApiError && access.error.code === "ADMIN_REAUTH_REQUIRED";
  if (user && reauth) {
    return (
      <Notice
        title="Please sign in again"
        body="For security, the admin console needs a sign-in from the last 12 hours."
        action={
          <Button
            className="mt-4 w-full"
            disabled={signingOut}
            onClick={async () => {
              setSigningOut(true);
              try {
                await signOut();
              } finally {
                void navigate({ to: "/auth", search: { mode: "login" } });
              }
            }}
          >
            {signingOut ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            Sign in again
          </Button>
        }
      />
    );
  }

  if (!user) return <Navigate to={ADMIN_DENIED_REDIRECT} replace />;

  // 401/403: not an admin (or no longer signed in). Anything else is a network or
  // server failure, which must not bounce a real admin to the home page.
  const denied = access.error instanceof ApiError && [401, 403].includes(access.error.status);
  if (access.error && !denied) {
    return (
      <Notice
        title="Something went wrong"
        body="Check your connection and try again."
        action={
          <div className="mt-4 grid gap-2">
            <Button className="w-full" onClick={() => void access.refetch()}>
              Try again
            </Button>
            <Button asChild variant="outline" className="w-full">
              <Link to={ADMIN_DENIED_REDIRECT}>Go to the home page</Link>
            </Button>
          </div>
        }
      />
    );
  }
  if (!access.data?.isAdmin) return <Navigate to={ADMIN_DENIED_REDIRECT} replace />;
  // A new Admin or Moderator completes their administrative profile first (no skip).
  if (access.data.profile_required)
    return <StaffProfileForm onDone={() => void access.refetch()} />;
  if (!roleReady) return <AccountSwitching role={access.data.role ?? "admin"} />;
  return (
    <StaffRoleContext.Provider value={access.data.role ?? "admin"}>
      <AdminShell>{children}</AdminShell>
    </StaffRoleContext.Provider>
  );
}

function Notice({ title, body, action }: { title: string; body: string; action: ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center px-4">
      <div className="card-surface max-w-sm p-6 text-center">
        <ShieldCheck className="mx-auto size-10 text-primary" aria-hidden="true" />
        <h1 className="mt-3 text-base font-semibold">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{body}</p>
        {action}
      </div>
    </div>
  );
}
