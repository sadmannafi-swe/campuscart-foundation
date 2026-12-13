import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, LogOut } from "lucide-react";
import { toast } from "sonner";
import { ACCOUNT_ROLE_LABELS } from "@shared/roles";
import { SwitchAccount } from "@/components/layout/SwitchAccount";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiPost } from "@/lib/api";
import { useStaffRole } from "@/lib/roles";

/**
 * The staff member's own account in the console: switch to another account type, or
 * resign from the Admin / Moderator role (with confirmation). The API refuses the only
 * remaining Admin's resignation.
 */
export function ConsoleAccount() {
  const role = useStaffRole();
  const label = ACCOUNT_ROLE_LABELS[role];
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);

  async function resign() {
    setBusy(true);
    try {
      await apiPost("/account/staff/resign", { confirm: "RESIGN" });
      toast.success(`You're no longer ${role === "admin" ? "an Admin" : "a Moderator"}.`);
      setOpen(false);
      await queryClient.invalidateQueries();
      void navigate({ to: "/", replace: true });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not resign.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card-surface mb-6 p-4" aria-labelledby="console-account-h">
      <h2 id="console-account-h" className="text-sm font-semibold">
        Your account · {label}
      </h2>
      <SwitchAccount className="-mx-3 mt-1" />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <p className="text-xs text-muted-foreground">
          Resigning removes your {label} access. Your Buyer and Seller accounts stay as they are.
        </p>
        <Button
          size="sm"
          variant="outline"
          className="text-destructive hover:text-destructive"
          onClick={() => {
            setTyped("");
            setOpen(true);
          }}
        >
          <LogOut className="size-4" aria-hidden="true" /> Resign as {label}
        </Button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Resign as {label}?</DialogTitle>
            <DialogDescription>
              You lose access to the admin console straight away. Only an Admin can give you the
              role again. If you're the only Admin, you can't resign until another Admin is added.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="resign-confirm">Type RESIGN to confirm</Label>
            <Input
              id="resign-confirm"
              autoComplete="off"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={busy || typed.trim() !== "RESIGN"}
              onClick={() => void resign()}
            >
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              Resign
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
