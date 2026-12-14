import { useMemo, useState } from "react";
import { Building2, Check, MapPin, Search, Store, Truck } from "lucide-react";
import { PICKUP_ADDRESS, type DeliveryZoneOption } from "@shared/delivery";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { chargeText, type CheckoutDeliveryState } from "@/lib/checkoutDelivery";

/**
 * Delivery or pickup for the order. Zones are the ones every store in the order delivers
 * to; each store's own charge is shown in the summary (the server recalculates it).
 */
export function CheckoutDelivery({
  zones,
  pickup,
  value,
  onChange,
  zoneCharges,
  othersNotes = [],
}: {
  zones: DeliveryZoneOption[];
  pickup: boolean;
  value: CheckoutDeliveryState;
  onChange: (v: CheckoutDeliveryState) => void;
  /** Charge label per zone key (single store: its price; several stores: "varies"). */
  zoneCharges: (zone: DeliveryZoneOption) => string;
  /** What each seller says "Others" covers. */
  othersNotes?: string[];
}) {
  const [query, setQuery] = useState("");
  const zone = zones.find((z) => z.key === value.zone) ?? null;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return zones;
    return zones.filter(
      (z) =>
        z.name.toLowerCase().includes(q) ||
        (z.name_bn ?? "").includes(query.trim()) ||
        z.halls?.some((h) => h.name.toLowerCase().includes(q)),
    );
  }, [zones, query]);
  const set = (patch: Partial<CheckoutDeliveryState>) => onChange({ ...value, ...patch });

  return (
    <section className="card-surface space-y-3 p-4" aria-labelledby="ful-h">
      <h2 id="ful-h" className="text-base font-semibold">
        Delivery or pickup
      </h2>
      <div role="radiogroup" aria-label="Delivery or pickup" className="grid gap-2 sm:grid-cols-2">
        {[
          { id: "delivery" as const, label: "Delivery", hint: "To your hall or area", Icon: Truck },
          ...(pickup
            ? [
                {
                  id: "pickup" as const,
                  label: "Pickup",
                  hint: `${PICKUP_ADDRESS} · Free`,
                  Icon: Store,
                },
              ]
            : []),
        ].map((c) => (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={value.method === c.id}
            data-testid={`fulfillment-${c.id}`}
            onClick={() => set({ method: c.id })}
            className={cn(
              "flex items-start gap-2 rounded-xl border border-border p-3 text-left transition-colors hover:border-primary/50",
              value.method === c.id && "border-primary bg-primary-soft/50 ring-1 ring-primary",
            )}
          >
            <c.Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            <span>
              <span className="block text-sm font-semibold">{c.label}</span>
              <span className="block text-[11px] text-muted-foreground">{c.hint}</span>
            </span>
          </button>
        ))}
      </div>

      {value.method === "pickup" ? (
        <p className="flex items-start gap-2 rounded-xl bg-muted/50 p-3 text-sm">
          <MapPin className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <span>
            Pick up your order at <span className="font-semibold">{PICKUP_ADDRESS}</span>. No
            delivery charge. The seller will message you when it's ready.
          </span>
        </p>
      ) : zones.length === 0 ? (
        <p
          className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive"
          data-testid="delivery-unavailable"
        >
          Delivery isn't available for this order: the seller hasn't set delivery areas yet, or the
          stores in your cart don't deliver to a common area.
          {pickup ? " Choose pickup," : ""} order from the stores separately, or message the seller.
        </p>
      ) : (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="zone-search">Delivery area</Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="zone-search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search area or hall"
                className="pl-9"
                autoComplete="off"
              />
            </div>
            <div
              role="radiogroup"
              aria-label="Delivery area"
              className="grid max-h-64 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2"
              data-testid="zone-list"
            >
              {filtered.map((z) => (
                <button
                  key={z.key}
                  type="button"
                  role="radio"
                  aria-checked={value.zone === z.key}
                  onClick={() => set({ zone: z.key, hall: z.kind === "hall" ? value.hall : "" })}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-left text-sm transition-colors hover:border-primary/50",
                    value.zone === z.key && "border-primary bg-primary-soft/50 ring-1 ring-primary",
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{z.name}</span>
                    {z.name_bn && (
                      <span className="block truncate text-[11px] text-muted-foreground">
                        {z.name_bn}
                      </span>
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-muted-foreground">
                    {zoneCharges(z)}
                    {value.zone === z.key && (
                      <Check className="size-3.5 text-primary" aria-hidden="true" />
                    )}
                  </span>
                </button>
              ))}
              {filtered.length === 0 && (
                <p className="text-xs text-muted-foreground">No area matches "{query}".</p>
              )}
            </div>
          </div>

          {zone?.kind === "hall" && (
            <div className="space-y-1.5">
              <Label id="hall-l">Your hall</Label>
              <div
                role="radiogroup"
                aria-labelledby="hall-l"
                className="grid gap-1.5 sm:grid-cols-3"
                data-testid="hall-list"
              >
                {(zone.halls ?? []).map((h) => (
                  <button
                    key={h.key}
                    type="button"
                    role="radio"
                    aria-checked={value.hall === h.key}
                    onClick={() => set({ hall: h.key })}
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm transition-colors hover:border-primary/50",
                      value.hall === h.key &&
                        "border-primary bg-primary-soft/50 ring-1 ring-primary",
                    )}
                  >
                    <span className="flex items-center gap-1.5 font-semibold">
                      <Building2 className="size-3.5 text-primary" aria-hidden="true" />
                      {h.name}
                    </span>
                    <span className="text-xs font-semibold text-muted-foreground">
                      {chargeText(h.free, h.charge)}
                    </span>
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Add your room or other instructions in the note for the seller.
              </p>
            </div>
          )}

          {zone?.kind === "others" && othersNotes.length > 0 && (
            <p
              className="rounded-lg bg-muted/60 p-2.5 text-xs text-muted-foreground"
              data-testid="others-note"
            >
              <span className="font-semibold text-foreground">“Others” covers: </span>
              {othersNotes.join(" · ")}
            </p>
          )}

          {zone && zone.kind !== "hall" && (
            <div className="space-y-1.5">
              <Label htmlFor="co-address">
                {zone.kind === "others" ? "Your location" : "Detailed address"}
              </Label>
              <Textarea
                id="co-address"
                value={value.address}
                onChange={(e) => set({ address: e.target.value.slice(0, 300) })}
                rows={2}
                placeholder={
                  zone.kind === "others"
                    ? "Type your area and address"
                    : "House, road, landmark or building"
                }
                required
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
