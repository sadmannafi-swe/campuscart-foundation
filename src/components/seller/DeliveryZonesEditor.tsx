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
        <>
          <label className="flex items-center gap-1.5 text-xs">
            <Switch
              checked={value.free}
              onCheckedChange={(free) => onChange({ ...value, free })}
              aria-label={`Free delivery to ${label}`}
            />
            Free
          </label>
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
                placeholder="0"
                aria-label={`Delivery charge for ${label} (taka)`}
                className="h-9 w-20 rounded-l-none"
              />
            </div>
          )}
        </>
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
                {HALLS.map((h) => (
                  <ChargeRow
                    key={h.key}
                    label={h.name}
                    value={value.halls[h.key]!}
                    onChange={(v) => setHall(h.key, v)}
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
