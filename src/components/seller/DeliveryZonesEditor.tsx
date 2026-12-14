import { useId, type ReactNode } from "react";
import { Building2, MapPin, Plus, Store as StoreIcon, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DEFAULT_ZONES,
  HALLS,
  MAX_CUSTOM_ZONES,
  OTHERS_NOTE_MAX,
  PICKUP_ADDRESS,
  ZONE_NAME_MAX,
} from "@shared/delivery";
import { newZoneKey, type ChargeDraft, type DeliveryDraft } from "@/lib/deliveryDraft";
import { cn } from "@/lib/utils";

/**
 * The charge box and an explicit "Free delivery" button. Nothing is free unless the
 * seller presses it: an empty box is an error, never a silent ৳0.
 */
function ChargeInput({
  value,
  onChange,
  name,
}: {
  value: ChargeDraft;
  onChange: (v: ChargeDraft) => void;
  name: string;
}) {
  const id = useId();
  return (
    <div className="flex flex-wrap items-center gap-2">
      {!value.free && (
        <div className="flex items-center">
          <span className="grid h-9 place-items-center rounded-l-md border border-r-0 border-input bg-muted px-2 text-sm text-muted-foreground">
            ৳
          </span>
          <Input
            id={id}
            inputMode="numeric"
            value={value.charge}
            onChange={(e) =>
              onChange({ ...value, charge: e.target.value.replace(/\D/g, "").slice(0, 4) })
            }
            placeholder="e.g. 30"
            aria-label={`Delivery charge for ${name} (taka)`}
            aria-invalid={value.charge.trim() === "" || undefined}
            className="h-9 w-20 rounded-l-none"
          />
        </div>
      )}
      <button
        type="button"
        aria-pressed={value.free}
        aria-label={`Free delivery to ${name}`}
        onClick={() => onChange({ ...value, free: !value.free })}
        className={cn(
          "h-9 rounded-md border px-2.5 text-xs font-semibold transition-colors",
          value.free
            ? "border-success/40 bg-success/10 text-success"
            : "border-input text-muted-foreground hover:text-foreground",
        )}
      >
        {value.free ? "Free delivery ✓" : "Free delivery"}
      </button>
    </div>
  );
}

function SectionCard({
  id,
  icon: Icon,
  title,
  hint,
  action,
  children,
}: {
  id: string;
  icon: typeof MapPin;
  title: string;
  hint: string;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="card-surface space-y-4 p-4 sm:p-5" aria-labelledby={`${id}-h`} id={id}>
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={`${id}-h`} className="font-display text-base font-semibold">
            {title}
          </h2>
          <p className="text-xs text-muted-foreground">{hint}</p>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** One area: on/off, then its charge. */
function AreaRow({
  label,
  value,
  onChange,
  children,
  extra,
}: {
  label: ReactNode;
  value: ChargeDraft;
  onChange: (v: ChargeDraft) => void;
  children?: ReactNode;
  extra?: ReactNode;
}) {
  const name = typeof label === "string" ? label : "this area";
  return (
    <div
      className={cn(
        "space-y-2 rounded-xl border border-border p-3",
        !value.active && "bg-muted/40",
      )}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-[9rem] flex-1 items-center gap-2">
          <Switch
            checked={value.active}
            onCheckedChange={(active) => onChange({ ...value, active })}
            aria-label={`Deliver to ${name}`}
          />
          <span
            className={cn(
              "min-w-0 flex-1 text-sm font-semibold",
              !value.active && "text-muted-foreground",
            )}
          >
            {label}
          </span>
        </div>
        {value.active ? (
          <ChargeInput value={value} onChange={onChange} name={name} />
        ) : (
          <span className="text-xs text-muted-foreground">Not offered</span>
        )}
        {children}
      </div>
      {value.active && extra}
    </div>
  );
}

/**
 * The seller's delivery settings in three parts: hall delivery, other areas (default
 * areas, "Others" and the seller's own locations) and the free pickup point.
 */
export function DeliveryZonesEditor({
  value,
  onChange,
}: {
  value: DeliveryDraft;
  onChange: (d: DeliveryDraft) => void;
}) {
  const setZone = (k: string, v: ChargeDraft) =>
    onChange({ ...value, zones: { ...value.zones, [k]: v } });
  const setHall = (k: string, v: ChargeDraft) =>
    onChange({ ...value, halls: { ...value.halls, [k]: v } });
  const hall = value.zones["hall"]!;
  const selected = HALLS.filter((h) => value.halls[h.key]!.active);
  const sharedLabel = value.hallShared.free
    ? "Free"
    : value.hallShared.charge
      ? `৳${value.hallShared.charge}`
      : "not set yet";
  const noteId = useId();

  return (
    <div className="space-y-4" data-testid="delivery-zones">
      {/* 1. Hall delivery */}
      <SectionCard
        id="hall-delivery"
        icon={Building2}
        title="Hall delivery"
        hint="Delivery to the residential halls. Buyers pick their hall at checkout."
        action={
          <Switch
            checked={hall.active}
            onCheckedChange={(active) => setZone("hall", { ...hall, active })}
            aria-label="Offer hall delivery"
          />
        }
      >
        {hall.active ? (
          <div className="space-y-4">
            <fieldset>
              <legend className="text-xs font-semibold">Which halls do you deliver to?</legend>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {HALLS.map((h) => {
                  const c = value.halls[h.key]!;
                  return (
                    <label
                      key={h.key}
                      className={cn(
                        "flex cursor-pointer items-center gap-2 rounded-lg border p-2.5 text-sm",
                        c.active ? "border-primary/50 bg-primary/5" : "border-border",
                      )}
                    >
                      <Checkbox
                        checked={c.active}
                        onCheckedChange={(v) => setHall(h.key, { ...c, active: v === true })}
                        aria-label={`Deliver to ${h.name}`}
                      />
                      {h.name}
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <fieldset>
              <legend className="text-xs font-semibold">How do you charge for halls?</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {(
                  [
                    [
                      true,
                      "One charge for all halls",
                      "Enter one amount used by every selected hall. You can still give a single hall its own charge.",
                    ],
                    [
                      false,
                      "A separate charge per hall",
                      "Enter a different amount for each selected hall.",
                    ],
                  ] as const
                ).map(([shared, title, sub]) => (
                  <label
                    key={title}
                    className={cn(
                      "flex cursor-pointer gap-2 rounded-lg border p-3",
                      value.hallSharedOn === shared
                        ? "border-primary/60 bg-primary/5"
                        : "border-border",
                    )}
                  >
                    <input
                      type="radio"
                      name="hall-charge-mode"
                      checked={value.hallSharedOn === shared}
                      onChange={() => onChange({ ...value, hallSharedOn: shared })}
                      className="mt-0.5 accent-primary"
                    />
                    <span>
                      <span className="block text-sm font-semibold">{title}</span>
                      <span className="block text-[11px] text-muted-foreground">{sub}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            {selected.length === 0 ? (
              <p className="rounded-lg bg-warning/10 p-3 text-xs text-warning">
                Select at least one hall, or turn hall delivery off.
              </p>
            ) : value.hallSharedOn ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/40 p-3">
                  <p className="min-w-[9rem] flex-1 text-sm font-semibold">Shared hall charge</p>
                  <ChargeInput
                    value={value.hallShared}
                    onChange={(hallShared) => onChange({ ...value, hallShared })}
                    name="all halls"
                  />
                </div>
                {selected.map((h) => {
                  const c = value.halls[h.key]!;
                  return (
                    <div
                      key={h.key}
                      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border p-3"
                    >
                      <p className="min-w-[6rem] text-sm font-semibold">{h.name}</p>
                      <select
                        value={c.own ? "own" : "shared"}
                        onChange={(e) => setHall(h.key, { ...c, own: e.target.value === "own" })}
                        aria-label={`Charge for ${h.name}`}
                        className="h-9 rounded-md border border-input bg-background px-2 text-xs"
                      >
                        <option value="shared">Use shared charge ({sharedLabel})</option>
                        <option value="own">Its own charge</option>
                      </select>
                      {c.own && (
                        <ChargeInput value={c} onChange={(v) => setHall(h.key, v)} name={h.name} />
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-2">
                {selected.map((h) => (
                  <div
                    key={h.key}
                    className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3"
                  >
                    <p className="min-w-[6rem] flex-1 text-sm font-semibold">{h.name}</p>
                    <ChargeInput
                      value={value.halls[h.key]!}
                      onChange={(v) => setHall(h.key, v)}
                      name={h.name}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Hall delivery is off. Buyers in halls can still choose pickup.
          </p>
        )}
      </SectionCard>

      {/* 2. Other areas */}
      <SectionCard
        id="other-areas"
        icon={MapPin}
        title="Other areas"
        hint="Turn on the areas you deliver to and set each charge. Only areas you turn on are shown to buyers."
      >
        <div className="space-y-2">
          {DEFAULT_ZONES.filter((z) => z.kind !== "hall").map((z) => (
            <AreaRow
              key={z.key}
              label={`${z.name} — ${z.name_bn}`}
              value={value.zones[z.key]!}
              onChange={(v) => setZone(z.key, v)}
              extra={
                z.kind === "others" ? (
                  <div>
                    <label htmlFor={noteId} className="text-xs font-medium">
                      Which places does “Others” cover? <span className="text-destructive">*</span>
                    </label>
                    <Input
                      id={noteId}
                      value={value.othersNote}
                      maxLength={OTHERS_NOTE_MAX}
                      onChange={(e) => onChange({ ...value, othersNote: e.target.value })}
                      placeholder="e.g. Ashulia bazar area, Baipail"
                      className="mt-1 h-9"
                      data-testid="others-note"
                    />
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Buyers see this and type their exact location at checkout.
                    </p>
                  </div>
                ) : undefined
              }
            />
          ))}
        </div>

        <div>
          <p className="text-xs font-semibold">Your own locations</p>
          <p className="text-[11px] text-muted-foreground">
            Add a place that isn’t listed above, with its own charge.
          </p>
          <div className="mt-2 space-y-2">
            {value.custom.map((c, i) => (
              <AreaRow
                key={c.key}
                label={
                  <Input
                    value={c.name}
                    onChange={(e) => {
                      const custom = [...value.custom];
                      custom[i] = { ...c, name: e.target.value.slice(0, ZONE_NAME_MAX) };
                      onChange({ ...value, custom });
                    }}
                    placeholder="Location name, e.g. Ashulia Bazar"
                    aria-label="Custom location name"
                    className="h-9"
                  />
                }
                value={c}
                onChange={(v) => {
                  const custom = [...value.custom];
                  custom[i] = { ...c, ...v };
                  onChange({ ...value, custom });
                }}
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove ${c.name || "custom location"}`}
                  onClick={() =>
                    onChange({ ...value, custom: value.custom.filter((_, j) => j !== i) })
                  }
                >
                  <Trash2 className="size-4" />
                </Button>
              </AreaRow>
            ))}
          </div>
          {value.custom.length < MAX_CUSTOM_ZONES && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-2"
              onClick={() =>
                onChange({
                  ...value,
                  custom: [
                    ...value.custom,
                    { key: newZoneKey(), name: "", charge: "", free: false, active: true },
                  ],
                })
              }
            >
              <Plus className="size-4" /> Add a location
            </Button>
          )}
        </div>
      </SectionCard>

      {/* 3. Pickup */}
      <SectionCard
        id="pickup"
        icon={StoreIcon}
        title="Pickup"
        hint={`Buyers collect the order at ${PICKUP_ADDRESS}. Pickup is always free.`}
        action={
          <Switch
            id="pickup-toggle"
            checked={value.pickup}
            onCheckedChange={(pickup) => onChange({ ...value, pickup })}
            aria-label="Offer pickup"
          />
        }
      />
    </div>
  );
}
