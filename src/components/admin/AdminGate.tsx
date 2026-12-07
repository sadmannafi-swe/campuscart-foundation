import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";

/**
 * Renders its children only for a CampusCart admin (checked by the server on every
 * request too — this only decides what to show). Used by every admin page.
 *
 * Admin actions need a sign-in from the last 12 hours; an older session gets a
 * "sign in again" prompt instead of the console.
 */
export function AdminGate({ children }: { children: ReactNode }) {
  const { user, loading, signOut } = useAuth();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);
  const access = useQuery({
    queryKey: ["admin-access", user?.id],
    enabled: !!user,
    retry: false,
    queryFn: () => api<{ isAdmin: boolean }>("/admin/access"),
  });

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

  if (!user || !access.data?.isAdmin) {
    return (
      <Notice
        title="Admin access only"
        body={
          user
            ? "Your account is not a CampusCart administrator."
            : "Log in with your CampusCart administrator account to continue."
        }
        action={
          <Button asChild className="mt-4 w-full">
            {user ? (
              <Link to="/">Back to CampusCart</Link>
            ) : (
              <Link to="/auth" search={{ mode: "login" }}>
                Log in
              </Link>
            )}
          </Button>
        }
      />
    );
  }
  return <>{children}</>;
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
