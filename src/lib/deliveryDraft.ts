import {
  DEFAULT_ZONES,
  HALLS,
  MAX_DELIVERY_CHARGE,
  normalizeZoneName,
  type ChargeSetting,
  type CustomZone,
  type DeliverySettings,
} from "@shared/delivery";

/** Editable copy of one charge setting (the charge as typed). */
export interface ChargeDraft {
  charge: string;
  free: boolean;
  active: boolean;
}
export interface DeliveryDraft {
  zones: Record<string, ChargeDraft>;
  halls: Record<string, ChargeDraft>;
  /** "Same delivery charge for all halls" and that one charge. */
  hallSharedOn: boolean;
  hallShared: ChargeDraft;
  custom: (ChargeDraft & { id?: string | undefined; name: string; key: string })[];
  pickup: boolean;
}

/**
 * Nothing is free unless the seller chose Free delivery: a zone with no saved setting
 * starts with an empty charge to fill in, never a silent 0/Free.
 */
const toDraft = (s: ChargeSetting | undefined): ChargeDraft =>
  s
    ? { charge: s.free || s.charge === 0 ? "" : String(s.charge), free: s.free, active: s.active }
    : { charge: "", free: false, active: true };

let draftKey = 0;
export const newZoneKey = () => `new-${++draftKey}`;

export function deliveryDraft(settings: DeliverySettings | null | undefined): DeliveryDraft {
  const s = settings ?? {};
  return {
    zones: Object.fromEntries(DEFAULT_ZONES.map((z) => [z.key, toDraft(s.zones?.[z.key])])),
    halls: Object.fromEntries(HALLS.map((h) => [h.key, toDraft(s.halls?.[h.key])])),
    hallSharedOn: !!s.hall_shared,
    hallShared: s.hall_shared
      ? toDraft({ ...s.hall_shared, active: true })
      : { charge: "", free: false, active: true },
    custom: (s.custom ?? []).map((c) => ({ ...toDraft(c), id: c.id, name: c.name, key: c.id })),
    pickup: s.pickup !== false,
  };
}

/** Problems to fix before saving (empty = fine). Mirrors the API's checks. */
export function deliveryProblems(d: DeliveryDraft): string[] {
  const out: string[] = [];
  // Only zones the seller offers need a charge; 0 is "Free delivery", chosen explicitly.
  const bad = (c: ChargeDraft) =>
    c.active &&
    !c.free &&
    (!/^\d+$/.test(c.charge.trim()) ||
      Number(c.charge) < 1 ||
      Number(c.charge) > MAX_DELIVERY_CHARGE);
  const msg = `enter a delivery charge (৳1–${MAX_DELIVERY_CHARGE}) or choose Free delivery`;
  for (const z of DEFAULT_ZONES)
    if (z.kind !== "hall" && bad(d.zones[z.key]!)) out.push(`${z.name}: ${msg}`);
  if (d.zones["hall"]?.active) {
    if (d.hallSharedOn) {
      if (bad(d.hallShared)) out.push(`All halls: ${msg}`);
    } else for (const h of HALLS) if (bad(d.halls[h.key]!)) out.push(`${h.name}: ${msg}`);
  }
  const reserved = new Set(DEFAULT_ZONES.map((z) => normalizeZoneName(z.name)));
  const seen = new Set<string>();
  for (const c of d.custom) {
    const n = normalizeZoneName(c.name);
    if (n.length < 2) out.push("Give every custom zone a name (2+ characters)");
    else if (reserved.has(n)) out.push(`"${c.name}" is already a default zone`);
    else if (seen.has(n)) out.push(`"${c.name}" is listed twice`);
    seen.add(n);
    if (bad(c)) out.push(`${c.name || "Custom zone"}: ${msg}`);
  }
  return out;
}

const toSetting = (c: ChargeDraft): ChargeSetting => ({
  charge: c.free || !/^\d+$/.test(c.charge.trim()) ? 0 : Number(c.charge),
  free: c.free,
  active: c.active,
});

export function deliveryPayload(d: DeliveryDraft): DeliverySettings {
  return {
    zones: Object.fromEntries(
      Object.entries(d.zones).map(([k, v]) => [
        k,
        k === "hall" ? { ...toSetting(v), charge: 0, free: true } : toSetting(v),
      ]),
    ),
    halls: Object.fromEntries(Object.entries(d.halls).map(([k, v]) => [k, toSetting(v)])),
    hall_shared: d.hallSharedOn
      ? { charge: toSetting(d.hallShared).charge, free: d.hallShared.free }
      : null,
    custom: d.custom.map((c) => ({
      ...(c.id ? { id: c.id } : {}),
      name: c.name.trim(),
      ...toSetting(c),
    })) as CustomZone[],
    pickup: d.pickup,
  };
}
