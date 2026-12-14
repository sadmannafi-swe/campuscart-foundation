import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AlertTriangle, CheckCircle2, Info, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { SellerShell } from "@/components/seller/SellerShell";
import { DeliveryZonesEditor } from "@/components/seller/DeliveryZonesEditor";
import { Button } from "@/components/ui/button";
import { apiPatch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useSellerAccount } from "@/lib/seller";
import { deliveryDraft, deliveryPayload, deliveryProblems } from "@/lib/deliveryDraft";

export const Route = createFileRoute("/sell/dashboard/delivery")({
  component: DeliverySettingsPage,
});

function DeliverySettingsPage() {
  const { store, isLoading, isError, refetch } = useSellerAccount();
  const { refreshProfile } = useAuth();
  const saved = store?.delivery;
  const initial = useMemo(() => deliveryDraft(saved), [saved]);
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [justSaved, setJustSaved] = useState(false);
  useEffect(() => {
    setDraft(initial);
    setProblems([]);
  }, [initial]);

  const dirty = JSON.stringify(deliveryPayload(draft)) !== JSON.stringify(deliveryPayload(initial));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const found = deliveryProblems(draft);
    setProblems(found);
    if (found.length) {
      toast.error(found[0]!);
      return;
    }
    setBusy(true);
    try {
      await apiPatch("/seller/store", { delivery: deliveryPayload(draft) });
      await Promise.all([refreshProfile(), refetch()]);
      setJustSaved(true);
      toast.success("Delivery settings saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SellerShell title="Delivery">
      <div className="flex items-start gap-2 rounded-xl border border-border bg-primary-soft/40 p-3 text-xs">
        <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        <p>
          Choose where you deliver and what each place costs. Buyers only see places you turn on,
          and CampusCart charges exactly what you set here. Changes apply to new orders only —
          orders already placed keep the charge they were placed with.
        </p>
      </div>

      {isLoading ? (
        <div className="grid place-items-center py-16 text-muted-foreground">
          <Loader2 className="size-6 animate-spin" aria-label="Loading" />
        </div>
      ) : isError || !store ? (
        <div className="card-surface mt-4 p-6 text-center text-sm">
          <p>Couldn&apos;t load your delivery settings.</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => void refetch()}>
            Try again
          </Button>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="mt-4 space-y-4" noValidate>
          {!saved && (
            <div
              className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 p-3 text-xs"
              data-testid="delivery-not-set"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
              <p>
                You haven&apos;t saved delivery settings yet, so buyers can only choose free pickup
                from your store. Set the places you deliver to and their charges below, then press
                Save Changes.
              </p>
            </div>
          )}

          <DeliveryZonesEditor
            value={draft}
            onChange={(d) => {
              setDraft(d);
              setJustSaved(false);
              if (problems.length) setProblems(deliveryProblems(d));
            }}
          />

          {problems.length > 0 && (
            <div
              role="alert"
              className="rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive"
            >
              <p className="font-semibold">Please fix these before saving:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="sticky bottom-20 z-10 flex items-center justify-end gap-3 rounded-xl border border-border bg-background/95 p-3 shadow-sm backdrop-blur lg:bottom-4">
            <span className="mr-auto text-xs text-muted-foreground" aria-live="polite">
              {dirty ? (
                "You have unsaved changes"
              ) : justSaved ? (
                <span className="inline-flex items-center gap-1 text-success">
                  <CheckCircle2 className="size-3.5" aria-hidden="true" /> Saved
                </span>
              ) : (
                "All changes saved"
              )}
            </span>
            <Button type="submit" disabled={busy || (!dirty && !!saved)}>
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              Save Changes
            </Button>
          </div>
        </form>
      )}
    </SellerShell>
  );
}
