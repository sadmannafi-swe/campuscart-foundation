import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { DeliveryZoneOption } from "@shared/delivery";
import { DELAY_MESSAGE_MAX, MAX_DELIVERY_DAYS, MIN_DELIVERY_DAYS } from "@shared/deliveryTime";
import type { DeliveryTimeDraft } from "@/lib/deliveryTimeDraft";
import { cn } from "@/lib/utils";

const chip = (on: boolean) =>
  cn(
    "cursor-pointer rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
    on
      ? "border-primary bg-primary-soft text-primary"
      : "border-border bg-surface text-muted-foreground hover:border-primary/40",
  );

/** Guaranteed delivery days, an exceptional delay notice and same-day delivery. */
export function DeliveryTimeEditor({
  value: d,
  onChange,
  zones,
  products,
}: {
  value: DeliveryTimeDraft;
  onChange: (next: DeliveryTimeDraft) => void;
  zones: DeliveryZoneOption[];
  products: { id: string; name: string }[];
}) {
  const set = (patch: Partial<DeliveryTimeDraft>) => onChange({ ...d, ...patch });
  const toggle = (list: string[], v: string) =>
    list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <Label htmlFor="dt-days">Guaranteed delivery time (days)</Label>
        <Input
          id="dt-days"
          type="number"
          inputMode="numeric"
          min={MIN_DELIVERY_DAYS}
          max={MAX_DELIVERY_DAYS}
          value={d.maxDays}
          onChange={(e) => set({ maxDays: e.target.value })}
          placeholder="e.g. 3"
          className="max-w-40"
        />
        <p className="text-[11px] text-muted-foreground">
          The most days an order takes to reach the buyer. Shown on your store, products, checkout
          and orders. Leave empty to show no guarantee.
        </p>
      </div>

      <div className="space-y-3 rounded-[12px] border border-border p-3">
        <label className="flex items-center justify-between gap-3">
          <span>
            <span className="block text-sm font-semibold">Exceptional delay notice</span>
            <span className="block text-[11px] text-muted-foreground">
              Exams, holidays, stock delays… While it's on, buyers see your notice instead of a
              guarantee, and same-day delivery pauses.
            </span>
          </span>
          <Switch checked={d.delayOn} onCheckedChange={(v) => set({ delayOn: v })} />
        </label>
        {d.delayOn && (
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
            <div className="space-y-1.5">
              <Label htmlFor="dt-delay">Notice for buyers</Label>
              <Textarea
                id="dt-delay"
                rows={2}
                maxLength={DELAY_MESSAGE_MAX}
                value={d.delayMessage}
                onChange={(e) => set({ delayMessage: e.target.value })}
                placeholder="e.g. Exams this week — orders ship from Sunday."
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dt-until">Last day</Label>
              <Input
                id="dt-until"
                type="date"
                value={d.delayUntil}
                onChange={(e) => set({ delayUntil: e.target.value })}
              />
            </div>
          </div>
        )}
      </div>

      <div className="space-y-3 rounded-[12px] border border-border p-3">
        <label className="flex items-center justify-between gap-3">
          <span>
            <span className="block text-sm font-semibold">Same-day delivery</span>
            <span className="block text-[11px] text-muted-foreground">
              Orders placed before the cutoff (Bangladesh time) are delivered the same day. Later
              orders aren't same-day unless you and the buyer agree on it.
            </span>
          </span>
          <Switch checked={d.sameDayOn} onCheckedChange={(v) => set({ sameDayOn: v })} />
        </label>
        {d.sameDayOn && (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="dt-cutoff">Cutoff time</Label>
              <Input
                id="dt-cutoff"
                type="time"
                value={d.cutoff}
                onChange={(e) => set({ cutoff: e.target.value })}
                className="max-w-40"
              />
            </div>
            <fieldset className="space-y-1.5">
              <legend className="text-sm font-medium">Areas</legend>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={d.zones.length === 0}
                  className={chip(d.zones.length === 0)}
                  onClick={() => set({ zones: [] })}
                >
                  All my delivery areas
                </button>
                {zones.map((z) => (
                  <button
                    key={z.key}
                    type="button"
                    aria-pressed={d.zones.includes(z.key)}
                    className={chip(d.zones.includes(z.key))}
                    onClick={() => set({ zones: toggle(d.zones, z.key) })}
                  >
                    {z.name}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset className="space-y-1.5">
              <legend className="text-sm font-medium">Products</legend>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={d.allProducts}
                  className={chip(d.allProducts)}
                  onClick={() => set({ allProducts: true })}
                >
                  All products
                </button>
                <button
                  type="button"
                  aria-pressed={!d.allProducts}
                  className={chip(!d.allProducts)}
                  onClick={() => set({ allProducts: false })}
                >
                  Selected products
                </button>
              </div>
              {!d.allProducts && (
                <ul className="max-h-56 space-y-1 overflow-y-auto rounded-[10px] bg-muted/50 p-2">
                  {products.length === 0 && (
                    <li className="text-xs text-muted-foreground">You have no products yet.</li>
                  )}
                  {products.map((p) => (
                    <li key={p.id}>
                      <label className="flex cursor-pointer items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="size-4 accent-[var(--primary)]"
                          checked={d.products.includes(p.id)}
                          onChange={() => set({ products: toggle(d.products, p.id) })}
                        />
                        <span className="truncate">{p.name}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </fieldset>
          </>
        )}
      </div>
    </div>
  );
}
