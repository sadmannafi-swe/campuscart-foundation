import { useId } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_ZONES,
  HALLS,
  MAX_CUSTOM_ZONES,
  PICKUP_ADDRESS,
  ZONE_NAME_MAX,
} from "@shared/delivery";
import { newZoneKey, type ChargeDraft, type DeliveryDraft } from "@/lib/deliveryDraft";
import { cn } from "@/lib/utils";

function ChargeRow({
  label,
  sub,
  value,
  onChange,
  showCharge = true,
  children,
}: {
  label: React.ReactNode;
  sub?: string | undefined;
  value: ChargeDraft;
  onChange: (v: ChargeDraft) => void;
  showCharge?: boolean;
  children?: React.ReactNode;
}) {
  const id = useId();
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border p-3",
        !value.active && "bg-muted/40",
      )}
    >
      <div className="min-w-[8rem] flex-1">
        <p className={cn("text-sm font-semibold", !value.active && "text-muted-foreground")}>
          {label}
        </p>
        {sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}
      </div>
      {showCharge && value.active && (
        <ChargeInput value={value} onChange={onChange} label={label} id={id} />
      )}
      <label className="flex items-center gap-1.5 text-xs">
        <Switch
          checked={value.active}
          onCheckedChange={(active) => onChange({ ...value, active })}
          aria-label={`Deliver to ${label}`}
        />
        {value.active ? "Active" : "Off"}
      </label>
      {children}
    </div>
  );
}

/**
 * The charge box, enabled by default, and an explicit "Free delivery" button. Free hides
 * the box and saves 0; pressing it again brings the box back.
 */
function ChargeInput({
  value,
  onChange,
  label,
  id,
}: {
  value: ChargeDraft;
  onChange: (v: ChargeDraft) => void;
  label: React.ReactNode;
  id: string;
}) {
  const name = typeof label === "string" ? label : "this zone";
  return (
    <>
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
    </>
  );
}

/** The seller's delivery zones, hall charges, custom zones and pickup. */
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
  const sharedId = useId();
  return (
    <div className="space-y-2" data-testid="delivery-zones">
      {DEFAULT_ZONES.map((z) =>
        z.kind === "hall" ? (
          <div key={z.key} className="space-y-2">
            <ChargeRow
              label={`${z.name} — ${z.name_bn}`}
              sub="Buyers pick their hall; each hall has its own charge."
              value={hall}
              onChange={(v) => setZone(z.key, v)}
              showCharge={false}
            />
            {hall.active && (
              <div className="ml-3 space-y-2 border-l-2 border-border pl-3">
                <label className="flex items-center gap-2 text-xs font-medium">
                  <Switch
                    checked={value.hallSharedOn}
                    onCheckedChange={(hallSharedOn) => onChange({ ...value, hallSharedOn })}
                    aria-label="Same delivery charge for all halls"
                  />
                  Same delivery charge for all halls
                </label>
                {value.hallSharedOn && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border p-3">
                    <p className="min-w-[8rem] flex-1 text-sm font-semibold">All halls</p>
                    <ChargeInput
                      value={value.hallShared}
                      onChange={(hallShared) => onChange({ ...value, hallShared })}
                      label="all halls"
                      id={`${sharedId}-charge`}
                    />
                  </div>
                )}
                {HALLS.map((h) => (
                  <ChargeRow
                    key={h.key}
                    label={h.name}
                    value={value.halls[h.key]!}
                    onChange={(v) => setHall(h.key, v)}
                    showCharge={!value.hallSharedOn}
                  />
                ))}
              </div>
            )}
          </div>
        ) : (
          <ChargeRow
            key={z.key}
            label={`${z.name} — ${z.name_bn}`}
            sub={
              z.kind === "others" ? "Buyers type their location; you set the charge." : undefined
            }
            value={value.zones[z.key]!}
            onChange={(v) => setZone(z.key, v)}
          />
        ),
      )}

      <div className="pt-2">
        <p className="text-xs font-semibold text-muted-foreground">Your own zones</p>
        <div className="mt-2 space-y-2">
          {value.custom.map((c, i) => (
            <ChargeRow
              key={c.key}
              label={
                <Input
                  value={c.name}
                  onChange={(e) => {
                    const custom = [...value.custom];
                    custom[i] = { ...c, name: e.target.value.slice(0, ZONE_NAME_MAX) };
                    onChange({ ...value, custom });
                  }}
                  placeholder="Zone name, e.g. Ashulia Bazar"
                  aria-label="Custom zone name"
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
                aria-label={`Remove ${c.name || "custom zone"}`}
                onClick={() =>
                  onChange({ ...value, custom: value.custom.filter((_, j) => j !== i) })
                }
              >
                <Trash2 className="size-4" />
              </Button>
            </ChargeRow>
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
            <Plus className="size-4" /> Add a zone
          </Button>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 rounded-xl border border-border p-3">
        <div>
          <Label htmlFor="pickup-toggle" className="text-sm font-semibold">
            Pickup point
          </Label>
          <p className="text-[11px] text-muted-foreground">
            Buyers collect at {PICKUP_ADDRESS}. No delivery charge.
          </p>
        </div>
        <Switch
          id="pickup-toggle"
          checked={value.pickup}
          onCheckedChange={(pickup) => onChange({ ...value, pickup })}
        />
      </div>
    </div>
  );
}
