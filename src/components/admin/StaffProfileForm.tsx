import { useEffect, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import {
  ACCOUNT_ROLE_LABELS,
  STAFF_AFFILIATION_LABELS,
  STAFF_AFFILIATIONS,
  checkStaffProfile,
  type StaffProfile,
  type StaffProfileState,
} from "@shared/roles";
import { UNIVERSITIES } from "@shared/universities";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, apiPut } from "@/lib/api";

const selectClass =
  "h-10 w-full rounded-[10px] border border-input bg-surface px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

const EMPTY: StaffProfile = {
  full_name: "",
  phone: "",
  university_slug: "diu",
  department: "",
  affiliation: "student",
  id_number: "",
};

/**
 * The administrative profile a new Admin or Moderator completes before the console
 * opens. Prefilled from their Buyer profile to review and correct; there is no skip —
 * the API keeps refusing console requests until it is saved.
 */
export function StaffProfileForm({ onDone }: { onDone: () => void }) {
  const state = useQuery({
    queryKey: ["staff-profile"],
    queryFn: () => api<StaffProfileState>("/account/staff/profile"),
    retry: false,
  });
  const [v, setV] = useState<StaffProfile>(EMPTY);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (state.data) setV({ ...EMPTY, ...state.data.profile });
  }, [state.data]);
  const set = (patch: Partial<StaffProfile>) => setV((p) => ({ ...p, ...patch }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const check = checkStaffProfile(
      v,
      UNIVERSITIES.map((u) => u.slug),
    );
    if ("error" in check) return void toast.error(check.error);
    if (!confirm) return void toast.error("Confirm that your details are correct.");
    setBusy(true);
    try {
      await apiPut("/account/staff/profile", { ...check.value, confirm: true });
      toast.success("Profile saved. Welcome to the console.");
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save your profile.");
    } finally {
      setBusy(false);
    }
  }

  if (state.isLoading)
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2 className="size-6 animate-spin text-primary" aria-label="Loading" />
      </div>
    );

  const role = state.data?.role ?? "moderator";
  return (
    <div className="grid min-h-screen place-items-center bg-background px-4 py-8">
      <form onSubmit={onSubmit} className="card-surface w-full max-w-lg space-y-4 p-5 sm:p-6">
        <div className="text-center">
          <ShieldCheck className="mx-auto size-10 text-primary" aria-hidden="true" />
          <h1 className="mt-2 text-lg font-semibold">
            Complete your {ACCOUNT_ROLE_LABELS[role]} profile
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Before you use the admin console, check these details. We filled in what your Buyer
            profile already has — correct anything that's wrong.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sp-name">Full name</Label>
          <Input
            id="sp-name"
            value={v.full_name}
            maxLength={80}
            onChange={(e) => set({ full_name: e.target.value })}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sp-phone">Mobile number</Label>
          <Input
            id="sp-phone"
            inputMode="tel"
            value={v.phone}
            maxLength={16}
            placeholder="01XXXXXXXXX"
            onChange={(e) => set({ phone: e.target.value })}
            required
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="sp-uni">University</Label>
            <select
              id="sp-uni"
              className={selectClass}
              value={v.university_slug}
              onChange={(e) => set({ university_slug: e.target.value })}
            >
              {UNIVERSITIES.map((u) => (
                <option key={u.slug} value={u.slug}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sp-aff">You are a</Label>
            <select
              id="sp-aff"
              className={selectClass}
              value={v.affiliation}
              onChange={(e) => set({ affiliation: e.target.value as StaffProfile["affiliation"] })}
            >
              {STAFF_AFFILIATIONS.map((a) => (
                <option key={a} value={a}>
                  {STAFF_AFFILIATION_LABELS[a]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sp-dept">Department</Label>
            <Input
              id="sp-dept"
              value={v.department}
              maxLength={80}
              onChange={(e) => set({ department: e.target.value })}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sp-id">Student / employee ID</Label>
            <Input
              id="sp-id"
              value={v.id_number}
              maxLength={30}
              onChange={(e) => set({ id_number: e.target.value })}
              required
            />
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Your ID and phone number are private: only you and CampusCart Admins can see them.
        </p>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-[var(--primary)]"
            checked={confirm}
            onChange={(e) => setConfirm(e.target.checked)}
          />
          I confirm these details are correct.
        </label>
        <Button type="submit" className="w-full" disabled={busy}>
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          Save and continue
        </Button>
      </form>
    </div>
  );
}
