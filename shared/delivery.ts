/**
 * Delivery zones, delivery charges and the pickup point, shared by the seller settings,
 * checkout and the API. The API recomputes every charge from the store's saved zones,
 * so a buyer can never choose their own delivery charge.
 *
 * A store's zones are the default campus zones (fixed keys, so a cart with several
 * stores can match them) plus the seller's own custom zones. "Hall" holds the halls,
 * each with its own charge. "Others" lets the buyer type the place; the seller sets its
 * charge. A store that never saved zones offers only the free pickup point until the
 * seller sets delivery charges; orders already placed keep the charge they were placed with.
 */

export const PICKUP_ADDRESS = "Knowledge Tower, AB4 Building";
export const FULFILLMENT_METHODS = ["delivery", "pickup"] as const;
export type FulfillmentMethod = (typeof FULFILLMENT_METHODS)[number];

export const MAX_DELIVERY_CHARGE = 2000;
export const MAX_CUSTOM_ZONES = 20;
export const ZONE_NAME_MAX = 40;
/** What the seller says "Others" covers, shown to buyers at checkout. */
export const OTHERS_NOTE_MIN = 3;
export const OTHERS_NOTE_MAX = 120;

export interface DefaultZoneDef {
  key: string;
  name: string;
  name_bn: string;
  kind: "hall" | "area" | "others";
}

export const DEFAULT_ZONES: readonly DefaultZoneDef[] = [
  { key: "hall", name: "Hall", name_bn: "হল", kind: "hall" },
  { key: "dattapara", name: "Dattapara", name_bn: "দত্তপাড়া", kind: "area" },
  { key: "changaon", name: "Changaon", name_bn: "চাঁনগাঁও", kind: "area" },
  { key: "model_town", name: "Model Town", name_bn: "মডেল টাউন", kind: "area" },
  { key: "khagan", name: "Khagan", name_bn: "খাগান", kind: "area" },
  { key: "akrain", name: "Akrain", name_bn: "আকরাইন", kind: "area" },
  { key: "paragram", name: "Paragram", name_bn: "পাড়াগ্রাম", kind: "area" },
  { key: "torque_fashion", name: "Torque Fashion", name_bn: "টর্ক ফ্যাশন", kind: "area" },
  { key: "others", name: "Others", name_bn: "অন্যান্য", kind: "others" },
];

export const HALLS: readonly { key: string; name: string }[] = [
  { key: "yksg_1", name: "YKSG - 1" },
  { key: "yksg_2", name: "YKSG - 2" },
  { key: "yksg_3", name: "YKSG - 3" },
  { key: "rasg_1", name: "RASG - 1" },
  { key: "rasg_2", name: "RASG - 2" },
];

/** One charge setting: a whole-taka charge, or free; inactive = not offered. */
export interface ChargeSetting {
  charge: number;
  free: boolean;
  active: boolean;
  /** Halls only: keeps this charge even while one charge is shared by all halls. */
  own_charge?: boolean;
}

/** What a seller saves (all optional: anything missing falls back to the defaults). */
export interface DeliverySettings {
  /** Default zones by key (hall's own charge is unused: each hall has one). */
  zones?: Partial<Record<string, ChargeSetting>>;
  halls?: Partial<Record<string, ChargeSetting>>;
  /**
   * "Same delivery charge for all halls": one charge (or free) used for every active
   * hall. Missing/null = each hall uses its own charge from `halls`.
   */
  hall_shared?: HallSharedCharge | null;
  custom?: CustomZone[];
  /** Buyers may collect at the pickup point (default true). */
  pickup?: boolean;
  /** Which places "Others" covers (set whenever Others is offered). */
  others_note?: string | null;
}

export interface HallSharedCharge {
  charge: number;
  free: boolean;
}

/** A charge the seller offers must be a positive amount or explicitly free. */
export const chargeProblem = (s: { charge: number; free: boolean; active: boolean }) =>
  s.active && !s.free && !(s.charge >= 1)
    ? "Enter a delivery charge or choose Free delivery"
    : null;

export interface CustomZone extends ChargeSetting {
  id: string;
  name: string;
}

/** A zone as checkout offers it. */
export interface DeliveryZoneOption {
  /** Default zone key, or "c:<normalized name>" for a custom zone. */
  key: string;
  name: string;
  name_bn: string | null;
  kind: "hall" | "area" | "others" | "custom";
  /** Whole taka; 0 when free. Halls: see `halls`. */
  charge: number;
  free: boolean;
  halls?: { key: string; name: string; charge: number; free: boolean }[];
  /** "Others": which places the seller covers. */
  note?: string | null;
}

/** "Model Town " → "model town": custom zones with the same name match across stores. */
export const normalizeZoneName = (name: string) =>
  name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

export const customZoneKey = (name: string) => `c:${normalizeZoneName(name)}`;

/** A zone the saved settings don't mention is not offered (never silently free). */
const NOT_OFFERED: ChargeSetting = { charge: 0, free: false, active: false };

const effective = (s: ChargeSetting | undefined): ChargeSetting =>
  s
    ? { charge: s.free ? 0 : s.charge, free: s.free || s.charge === 0, active: s.active }
    : NOT_OFFERED;

/**
 * The zones a store offers, in display order (inactive ones left out). A store that
 * has never saved its delivery settings offers no delivery zones — only the free
 * pickup point — so skipping setup can never mean "free delivery everywhere".
 */
export function storeZones(settings: DeliverySettings | null | undefined): DeliveryZoneOption[] {
  if (!settings) return [];
  const s = settings;
  const out: DeliveryZoneOption[] = [];
  for (const z of DEFAULT_ZONES) {
    const cfg = effective(s.zones?.[z.key]);
    if (!cfg.active) continue;
    if (z.kind === "hall") {
      const shared = s.hall_shared;
      const hallSetting = (key: string): ChargeSetting | undefined => {
        const own = s.halls?.[key];
        if (!shared || own?.own_charge) return own;
        return { charge: shared.charge, free: shared.free, active: own?.active ?? true };
      };
      const halls = HALLS.map((h) => ({ h, c: effective(hallSetting(h.key)) }))
        .filter(({ c }) => c.active)
        .map(({ h, c }) => ({ key: h.key, name: h.name, charge: c.charge, free: c.free }));
      if (halls.length === 0) continue;
      out.push({
        key: z.key,
        name: z.name,
        name_bn: z.name_bn,
        kind: "hall",
        charge: 0,
        free: false,
        halls,
      });
      continue;
    }
    out.push({
      key: z.key,
      name: z.name,
      name_bn: z.name_bn,
      kind: z.kind,
      charge: cfg.charge,
      free: cfg.free,
      ...(z.kind === "others" && s.others_note ? { note: s.others_note } : {}),
    });
  }
  for (const c of s.custom ?? []) {
    const cfg = effective(c);
    if (!cfg.active) continue;
    out.push({
      key: customZoneKey(c.name),
      name: c.name.trim(),
      name_bn: null,
      kind: "custom",
      charge: cfg.charge,
      free: cfg.free,
    });
  }
  return out;
}

export const pickupOffered = (settings: DeliverySettings | null | undefined) =>
  settings?.pickup !== false;

/** The buyer's choice at checkout. */
export interface DeliverySelection {
  method: FulfillmentMethod;
  zone?: string | null;
  hall?: string | null;
  /** Detailed address (area / custom zones) or the place typed for "Others". */
  address?: string | null;
}

/** Where an order's delivery charge came from (snapshot on the order). */
export type ChargeRule = "pickup" | "hall_shared" | "hall" | "area" | "others" | "custom";

export type DeliveryQuote =
  | {
      ok: true;
      method: FulfillmentMethod;
      charge: number;
      /** Free delivery (or pickup): no charge by the seller's explicit choice. */
      free: boolean;
      /** Which of the seller's settings set the charge (kept on the order). */
      rule: ChargeRule;
      zone_key: string | null;
      zone_name: string | null;
      hall: string | null;
      /** What the order's delivery address says. */
      address: string;
    }
  | { ok: false; error: string };

/**
 * One store's delivery charge for the buyer's choice. Pure: the API runs it on the
 * store's saved settings (the client's numbers are never used), checkout runs it to show
 * the same number in advance.
 */
export function quoteDelivery(
  settings: DeliverySettings | null | undefined,
  sel: DeliverySelection,
  storeName = "This store",
): DeliveryQuote {
  if (sel.method === "pickup") {
    if (!pickupOffered(settings))
      return { ok: false, error: `${storeName} doesn't offer pickup — choose delivery` };
    return {
      ok: true,
      method: "pickup",
      charge: 0,
      free: true,
      rule: "pickup",
      zone_key: null,
      zone_name: null,
      hall: null,
      address: `Pickup: ${PICKUP_ADDRESS}`,
    };
  }
  const zone = storeZones(settings).find((z) => z.key === sel.zone);
  if (!zone) return { ok: false, error: `${storeName} doesn't deliver to this area` };
  const typed = (sel.address ?? "").trim();
  if (zone.kind === "hall") {
    const hall = zone.halls?.find((h) => h.key === sel.hall);
    if (!hall) return { ok: false, error: `Choose your hall (${storeName} doesn't deliver to it)` };
    return {
      ok: true,
      method: "delivery",
      charge: hall.charge,
      free: hall.free,
      rule:
        settings?.hall_shared && !settings.halls?.[sel.hall ?? ""]?.own_charge
          ? "hall_shared"
          : "hall",
      zone_key: zone.key,
      zone_name: zone.name,
      hall: hall.name,
      address: `Hall — ${hall.name}`,
    };
  }
  if (typed.length < 3)
    return {
      ok: false,
      error: zone.kind === "others" ? "Enter your location" : "Enter your detailed address",
    };
  return {
    ok: true,
    method: "delivery",
    charge: zone.charge,
    free: zone.free,
    rule: zone.kind === "others" ? "others" : zone.kind === "custom" ? "custom" : "area",
    zone_key: zone.key,
    zone_name: zone.name,
    hall: null,
    address: `${zone.kind === "others" ? "Others" : zone.name} — ${typed}`,
  };
}

/** Zones every store in the cart offers (by key; halls only those all stores serve). */
export function commonZones(all: DeliveryZoneOption[][]): DeliveryZoneOption[] {
  if (all.length === 0) return [];
  const [first, ...rest] = all;
  const out: DeliveryZoneOption[] = [];
  for (const z of first!) {
    const others = rest.map((list) => list.find((o) => o.key === z.key));
    if (others.some((o) => !o)) continue;
    if (z.kind === "hall") {
      const halls = (z.halls ?? []).filter((h) =>
        others.every((o) => o!.halls?.some((x) => x.key === h.key)),
      );
      if (halls.length === 0) continue;
      out.push({ ...z, halls });
    } else out.push(z);
  }
  return out;
}
