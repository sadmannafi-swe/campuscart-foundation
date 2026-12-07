import { useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, ApiError, apiPost } from "@/lib/api";
import { useAuth } from "@/lib/auth";

type Methods = { password: boolean; google: boolean; google_available: boolean };

/**
 * "Delete account" on the account page. The server decides whether it's allowed
 * (no store, no orders in progress, not an admin) and checks the password — or, for
 * Google-only accounts, a sign-in from the last 15 minutes.
 */
export function DeleteAccount() {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const methods = useQuery({
    queryKey: ["sign-in-methods"],
    queryFn: () => api<Methods>("/me/sign-in-methods"),
  });
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; reauth: boolean } | null>(null);

  const needsPassword = methods.data?.password ?? true;
  const ready = confirm === "DELETE" && (!needsPassword || password.length > 0) && !busy;

  const reset = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setPassword("");
      setConfirm("");
      setError(null);
    }
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      await apiPost("/me/delete", {
        confirm,
        ...(needsPassword ? { password } : {}),
      });
      await signOut().catch(() => undefined);
      queryClient.clear();
      toast.success("Your account has been deleted.");
      void navigate({ to: "/diu", replace: true });
    } catch (err) {
      const reauth = err instanceof ApiError && err.code === "REAUTH_REQUIRED";
      setError({
        message: err instanceof Error ? err.message : "Your account could not be deleted.",
        reauth,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card-surface p-4">
      <h2 className="text-sm font-semibold">Delete account</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Permanently delete your CampusCart account. This can&apos;t be undone.
      </p>
      <AlertDialog open={open} onOpenChange={reset}>
        <AlertDialogTrigger asChild>
          <Button
            variant="outline"
            className="mt-3 w-full border-destructive/40 text-destructive hover:bg-destructive/5 hover:text-destructive"
          >
            <Trash2 className="mr-2 size-4" aria-hidden="true" />
            Delete my account
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <form onSubmit={submit} className="grid gap-4">
            <AlertDialogHeader>
              <AlertDialogTitle>Delete your account?</AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="grid gap-2 text-left text-sm">
                  <p>
                    Your profile, sign-in methods, notifications, followed stores and campus posts
                    (Pre-Owned, Blood, BashaLagbe) will be deleted.
                  </p>
                  <p>
                    Reviews you wrote stay but show as &ldquo;CampusCart buyer&rdquo;. Completed
                    orders stay in the seller&apos;s records.
                  </p>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>

            {needsPassword ? (
              <div className="grid gap-1.5">
                <Label htmlFor="delete-password">Your password</Label>
                <Input
                  id="delete-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            ) : null}
            <div className="grid gap-1.5">
              <Label htmlFor="delete-confirm">
                Type <span className="font-mono font-semibold">DELETE</span> to confirm
              </Label>
              <Input
                id="delete-confirm"
                autoComplete="off"
                autoCapitalize="characters"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value.trim())}
              />
            </div>

            {error ? (
              <div
                role="alert"
                className="rounded-md bg-destructive/10 p-3 text-sm text-destructive"
              >
                {error.message}
                {error.reauth ? (
                  <Button
                    type="button"
                    variant="link"
                    className="h-auto px-1 py-0 text-destructive underline"
                    onClick={async () => {
                      await signOut().catch(() => undefined);
                      void navigate({ to: "/auth", search: { mode: "login" } });
                    }}
                  >
                    Sign in again
                  </Button>
                ) : null}
              </div>
            ) : null}

            <AlertDialogFooter>
              <AlertDialogCancel type="button" disabled={busy}>
                Cancel
              </AlertDialogCancel>
              <Button type="submit" variant="destructive" disabled={!ready}>
                {busy ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" /> : null}
                Delete account
              </Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
