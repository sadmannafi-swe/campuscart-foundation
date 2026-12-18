import {
  DEPARTMENT_MAX,
  DEPARTMENT_OTHER,
  STORE_DESC_MIN_CHARS,
  storeDescriptionProblem,
} from "../../shared/accountForms";
import { isMailConfigured } from "../lib/mailer";
import { Router } from "express";
import { z } from "zod";
import {
  canMoveOrder,
  normalizeOrderStatus,
  ORDER_STATUSES,
  type OrderStatus,
  type SellerEarnings,
  type SellerReview,
} from "../../shared/types";
import {
  OTHER_STORE_CATEGORY,
  PRODUCT_CONDITIONS,
  STORE_CATEGORIES,
  isOpenUniversity,
} from "../../shared/universities";
import {
  LISTED_PRODUCT_CATEGORIES,
  OTHER_PRODUCT_CATEGORY,
  toProductCategory,
} from "../../shared/catalog";
import { customCategoryName } from "../lib/categories";
import { allowsCottonWeight, checkHierarchy } from "../../shared/categoryTree";
import {
  addDays,
  CUTOFF_RE,
  DELAY_MESSAGE_MAX,
  dhakaDate,
  MAX_DELAY_DAYS,
  MAX_DELIVERY_DAYS,
  MIN_DELIVERY_DAYS,
  type DeliveryTimeSettings,
} from "../../shared/deliveryTime";
import { COTTON_TYPE } from "../../shared/variants";
import { forgetMarketplaceSearch } from "../lib/catalog";
import { isValidEmail } from "../../shared/email/mime";
import {
  ACCOUNT_TYPES,
  AUTO_REPLY_MAX,
  DEFAULT_AUTO_REPLY,
  type AutoReplySettings,
  WALLETS,
  WALLET_NUMBER,
  WHATSAPP_DIGITS,
  type PaymentMethods,
} from "../../shared/sellerPayments";
import { assertOwnImageUrl, assertOwnPrivateId, withinUploadLimit } from "../lib/cloudinary";
import {
  DEFAULT_ZONES,
  HALLS,
  chargeProblem,
  MAX_CUSTOM_ZONES,
  MAX_DELIVERY_CHARGE,
  OTHERS_NOTE_MAX,
  OTHERS_NOTE_MIN,
  normalizeZoneName,
  storeZones,
  ZONE_NAME_MAX,
  type DeliverySettings,
} from "../../shared/delivery";
import {
  LINK_LABEL_MAX,
  MAX_OTHER_LINKS,
  normalizePhone,
  normalizeUrl,
  SOCIAL_KINDS,
  SOCIAL_LABEL,
  URL_MAX,
  type SocialKind,
  type StoreContactLinks,
} from "../../shared/storeContact";
import {
  db,
  isNotFound,
  isUniqueViolation,
  ORDER_INCLUDE,
  orders as orderRows,
  paymentStatusIs,
  paymentStatusNot,
  PRODUCT_INCLUDE,
  products as productRows,
  reviews as reviewRows,
  sellerIdentities,
  sellers as sellerRows,
  stores as storeRows,
  toApi,
  type ProductDoc,
  type SellerDoc,
  type StoreDoc,
} from "../lib/db";
import { badRequest, HttpError, me, newId, notFound, parse, requireUser } from "../lib/http";
import { notifyStatusChange } from "../lib/notify";
import { netSales } from "../lib/billing";
import { savePersonalDetails } from "../lib/profile";
import { sellerAnalytics } from "../lib/analytics";
import { ANALYTICS_RANGES } from "../../shared/analytics";
import { normalizeVariants, variantFieldsSchema, variantsInStock } from "../lib/variants";
import { orderToApi, restockOrder } from "./orders";
import {
  REJECTION_REASON_MAX,
  VERIFICATION_STATUSES,
  rejectionReasonProblem,
  type PaymentVerificationList,
} from "../../shared/paymentVerification";
import {
  ONLINE_PAYMENT,
  decidePayment,
  storeNames,
  verificationCounts,
  verificationDetail,
  verificationItem,
} from "../lib/paymentVerification";

export const sellerRouter = Router();
sellerRouter.use(requireUser);

const sellerOf = async (userId: string) =>
  sellerRows.maybe(await db().seller.findUnique({ where: { user_id: userId } }));
const storeOf = async (userId: string) =>
  storeRows.maybe(await db().store.findFirst({ where: { user_id: userId } }));

async function requireStore(userId: string): Promise<StoreDoc> {
  const store = await storeOf(userId);
  if (!store) throw notFound("Create your store first");
  return store;
}

sellerRouter.get("/account", async (req, res) => {
  const u = me(req);
  const [seller, store] = await Promise.all([sellerOf(u.id), storeOf(u.id)]);
  res.json({ seller: seller ? toApi(seller) : null, store: store ? toApi(store) : null });
});

/** A listed department, or the seller's own text when they picked "Other". */
const departmentSchema = z
  .string()
  .trim()
  .min(1, "Department is required.")
  .max(DEPARTMENT_MAX)
  .refine((v) => v.toLowerCase() !== DEPARTMENT_OTHER.toLowerCase(), {
    message: "Please type your department.",
  });

const sellerSchema = z.object({
  university_slug: z
    .string()
    .refine((s) => isOpenUniversity(s), "CampusCart is open only at DIU for now"),
  full_name: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(6).max(20),
  department: departmentSchema,
  batch: z.string().trim().min(1).max(20),
  student_id: z.string().trim().min(3).max(40),
  avatar_id: z.string().max(300).nullable().optional(),
  student_id_image: z.string().nullable().optional(),
});

export const EMAIL_NOT_VERIFIED =
  "Confirm your e-mail address before registering as a seller: open the link we e-mailed you, then come back to this page.";

sellerRouter.post("/account", async (req, res) => {
  const u = me(req);
  // The seller record uses the account e-mail for order mail, so it must be proven
  // to belong to them, whenever we're able to send the confirmation link at all.
  if (isMailConfigured() && !u.emailVerified) throw new HttpError(403, EMAIL_NOT_VERIFIED);
  const body = parse(sellerSchema, req.body);
  const now = new Date();
  const seller: SellerDoc = {
    _id: newId(),
    user_id: u.id,
    university_slug: body.university_slug,
    full_name: body.full_name,
    email: u.email, // the verified account address, never free text
    phone: body.phone,
    department: body.department,
    batch: body.batch,
    avatar_path: body.avatar_id
      ? await withinUploadLimit(assertOwnPrivateId(body.avatar_id, u.id, "avatar"), true)
      : null,
    status: "pending",
    order_email_enabled: true,
    notification_email: null,
    created_at: now,
    updated_at: now,
  };
  const idImage = body.student_id_image
    ? await withinUploadLimit(assertOwnPrivateId(body.student_id_image, u.id), true)
    : null;
  try {
    await db().seller.create({ data: sellerRows.data(seller) });
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, "You already have a seller account");
    throw err;
  }
  await db().sellerIdentity.create({
    data: sellerIdentities.data({
      _id: seller._id,
      user_id: u.id,
      student_id: body.student_id,
      student_id_image: idImage,
      created_at: now,
    }),
  });
  res.status(201).json(toApi(seller));
});

/** The seller edits their own personal details; university, e-mail and student ID stay fixed. */
sellerRouter.patch("/account", async (req, res) => {
  const u = me(req);
  if (!(await sellerOf(u.id))) throw notFound("Seller account not found");
  const body = parse(
    z.object({
      full_name: z.string().trim().min(2).max(80).optional(),
      phone: z.string().trim().min(6).max(20).optional(),
      department: departmentSchema.optional(),
      batch: z.string().trim().min(1).max(20).optional(),
      avatar_id: z.string().max(300).nullable().optional(),
    }),
    req.body,
  );
  await savePersonalDetails(u.id, {
    ...body,
    avatar_id:
      body.avatar_id === undefined || body.avatar_id === null
        ? body.avatar_id
        : await withinUploadLimit(assertOwnPrivateId(body.avatar_id, u.id, "avatar"), true),
  });
  res.json({ ok: true });
});

/** Optional WhatsApp: the 10 digits after the fixed +880 (empty/null clears it). */
const whatsappSchema = z
  .string()
  .trim()
  .transform((s) => s.replace(/[\s-]/g, ""))
  .refine((s) => s === "" || WHATSAPP_DIGITS.test(s), "Enter exactly 10 digits after +880")
  .transform((s) => s || null)
  .nullable();

const walletAccountSchema = z.object({
  account_type: z.enum(ACCOUNT_TYPES),
  number: z
    .string()
    .trim()
    .transform((s) => s.replace(/[\s-]/g, ""))
    .refine((s) => WALLET_NUMBER.test(s), "Enter an 11-digit mobile number, e.g. 01883240000"),
});
/** Each wallet is optional; null removes it. */
const paymentMethodsSchema = z
  .object({
    bkash: walletAccountSchema.nullable().optional(),
    nagad: walletAccountSchema.nullable().optional(),
  })
  .strict();

function cleanPaymentMethods(input: z.infer<typeof paymentMethodsSchema>): PaymentMethods {
  const out: PaymentMethods = {};
  for (const w of WALLETS) {
    const acc = input[w];
    if (acc) out[w] = { account_type: acc.account_type, number: acc.number };
  }
  return out;
}

/** Optional link: empty clears it; anything else must be a valid http(s) link to the right site. */
const linkField = (kind?: SocialKind) =>
  z
    .string()
    .max(URL_MAX + 20)
    .nullable()
    .optional()
    .transform((v, ctx) => {
      if (v === undefined) return undefined;
      if (v === null || !v.trim()) return null;
      const url = normalizeUrl(v, kind);
      if (!url) {
        ctx.addIssue({
          code: "custom",
          message: kind
            ? `Enter a valid ${SOCIAL_LABEL[kind]} link`
            : "Enter a valid link starting with https://",
        });
        return z.NEVER;
      }
      return url;
    });

const contactLinksSchema = z
  .object({
    phone: z
      .string()
      .max(30)
      .nullable()
      .optional()
      .transform((v, ctx) => {
        if (v === undefined) return undefined;
        if (v === null || !v.trim()) return null;
        const n = normalizePhone(v);
        if (!n) {
          ctx.addIssue({ code: "custom", message: "Enter a valid phone number" });
          return z.NEVER;
        }
        return n;
      }),
    facebook: linkField("facebook"),
    instagram: linkField("instagram"),
    website: linkField("website"),
    youtube: linkField("youtube"),
    others: z
      .array(
        z.object({
          label: z.string().trim().min(1, "Name each link").max(LINK_LABEL_MAX),
          url: linkField().pipe(z.string({ message: "Enter a valid link" })),
        }),
      )
      .max(MAX_OTHER_LINKS, `At most ${MAX_OTHER_LINKS} other links`)
      .optional(),
  })
  .strict();

function cleanContactLinks(
  input: z.infer<typeof contactLinksSchema>,
  prev: StoreContactLinks | null | undefined,
): StoreContactLinks {
  const out: StoreContactLinks = { ...(prev ?? {}) };
  for (const k of ["phone", ...SOCIAL_KINDS] as const) {
    const v = input[k];
    if (v !== undefined) out[k] = v;
  }
  if (input.others !== undefined) out.others = input.others;
  return out;
}

const chargeSetting = z.object({
  charge: z
    .number()
    .int("Delivery charges are whole taka")
    .min(0, "A charge can't be negative")
    .max(MAX_DELIVERY_CHARGE, `At most ৳${MAX_DELIVERY_CHARGE}`),
  free: z.boolean(),
  active: z.boolean(),
});
/** A hall can keep its own charge while "same charge for all halls" is on. */
const hallSetting = chargeSetting.extend({ own_charge: z.boolean().optional() });
/** Entries of a partial record (zones/halls the seller sent), skipping absent keys. */
const entries = <V>(r: Partial<Record<string, V>> | undefined) =>
  Object.entries(r ?? {}).filter((e): e is [string, V] => e[1] !== undefined);
const zoneKeys = DEFAULT_ZONES.map((z) => z.key) as [string, ...string[]];
const hallKeys = HALLS.map((h) => h.key) as [string, ...string[]];
const deliverySchema = z
  .object({
    zones: z.partialRecord(z.enum(zoneKeys), chargeSetting).optional(),
    halls: z.partialRecord(z.enum(hallKeys), hallSetting).optional(),
    hall_shared: z
      .object({
        charge: chargeSetting.shape.charge,
        free: z.boolean(),
      })
      .nullable()
      .optional(),
    custom: z
      .array(
        chargeSetting.extend({
          id: z.string().uuid().optional(),
          name: z
            .string()
            .trim()
            .min(2, "Zone names need at least 2 characters")
            .max(ZONE_NAME_MAX),
        }),
      )
      .max(MAX_CUSTOM_ZONES, `At most ${MAX_CUSTOM_ZONES} custom zones`)
      .optional(),
    pickup: z.boolean().optional(),
    /** Where "Others" delivery covers, shown to buyers (required when Others is on). */
    others_note: z.string().trim().max(OTHERS_NOTE_MAX).nullable().optional(),
  })
  .strict()
  .superRefine((d, ctx) => {
    // Never silently save 0: an offered zone has a positive charge or is marked free.
    type Named = [string, { charge: number; free: boolean; active: boolean }];
    const named: Named[] = [
      ...entries(d.zones)
        .filter(([k]) => k !== "hall")
        .map(([k, v]): Named => [DEFAULT_ZONES.find((z) => z.key === k)?.name ?? k, v]),
      // with a shared hall charge, only halls keeping their own charge need one
      ...entries(d.halls)
        .filter(([, v]) => !d.hall_shared || v.own_charge)
        .map(([k, v]): Named => [HALLS.find((h) => h.key === k)?.name ?? k, v]),
      ...(d.custom ?? []).map((c): Named => [c.name, c]),
    ];
    if (d.hall_shared && chargeProblem({ ...d.hall_shared, active: true }))
      ctx.addIssue({
        code: "custom",
        message: "Halls: enter the shared delivery charge or choose Free delivery",
      });
    for (const [name, v] of named) {
      const problem = chargeProblem(v);
      if (problem) ctx.addIssue({ code: "custom", message: `${name}: ${problem}` });
    }
    if (d.zones?.["others"]?.active && (d.others_note ?? "").trim().length < OTHERS_NOTE_MIN)
      ctx.addIssue({
        code: "custom",
        message: "Others: say which places “Others” covers (e.g. “Ashulia bazar area”)",
      });
    const reserved = new Set(DEFAULT_ZONES.map((z) => normalizeZoneName(z.name)));
    const seen = new Set<string>();
    for (const c of d.custom ?? []) {
      const n = normalizeZoneName(c.name);
      if (reserved.has(n))
        ctx.addIssue({ code: "custom", message: `"${c.name}" is already a default zone` });
      if (seen.has(n)) ctx.addIssue({ code: "custom", message: `"${c.name}" is listed twice` });
      seen.add(n);
    }
  });

const deliveryTimeSchema = z.object({
  max_days: z
    .number()
    .int("Use whole days.")
    .min(MIN_DELIVERY_DAYS, `Delivery takes at least ${MIN_DELIVERY_DAYS} day.`)
    .max(MAX_DELIVERY_DAYS, `Use at most ${MAX_DELIVERY_DAYS} days.`)
    .nullable()
    .optional(),
  delay: z
    .object({
      message: z
        .string()
        .trim()
        .min(5, "Say briefly why delivery is delayed.")
        .max(DELAY_MESSAGE_MAX),
      until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the last day of the delay."),
    })
    .nullable()
    .optional(),
  same_day: z
    .object({
      enabled: z.boolean(),
      cutoff: z.string().regex(CUTOFF_RE, "Use a cutoff time like 15:00."),
      zones: z.array(z.string().max(60)).max(60).default([]),
      products: z.union([z.literal("all"), z.array(z.string().uuid()).max(200)]).default("all"),
    })
    .nullable()
    .optional(),
});

/**
 * The delivery time a store saves. A delay notice must end within MAX_DELAY_DAYS and
 * not in the past; same-day zones must be zones the store delivers to, and same-day
 * products must be the store's own.
 */
async function cleanDeliveryTime(
  input: z.infer<typeof deliveryTimeSchema>,
  store: StoreDoc,
  delivery: DeliverySettings | null | undefined,
): Promise<DeliveryTimeSettings> {
  const before = store.delivery_time ?? {};
  const out: DeliveryTimeSettings = {
    max_days: input.max_days !== undefined ? input.max_days : (before.max_days ?? null),
    delay: input.delay !== undefined ? input.delay : (before.delay ?? null),
    same_day: input.same_day !== undefined ? input.same_day : (before.same_day ?? null),
  };
  if (input.delay) {
    const today = dhakaDate(new Date());
    if (input.delay.until < today) throw badRequest("The delay can't end in the past.");
    if (input.delay.until > addDays(today, MAX_DELAY_DAYS))
      throw badRequest(`A delay notice can run for at most ${MAX_DELAY_DAYS} days.`);
  }
  if (input.same_day) {
    const offered = new Set(storeZones(delivery).map((z) => z.key));
    const zones = [...new Set(input.same_day.zones)];
    if (zones.some((z) => !offered.has(z)))
      throw badRequest("Same-day zones must be zones you deliver to.");
    let products: "all" | string[] = "all";
    if (input.same_day.products !== "all") {
      const ids = [...new Set(input.same_day.products)];
      if (ids.length === 0) throw badRequest("Pick at least one product for same-day delivery.");
      const own = await db().product.count({ where: { id: { in: ids }, store_id: store._id } });
      if (own !== ids.length) throw badRequest("Same-day products must be your own products.");
      products = ids;
    }
    out.same_day = { ...input.same_day, zones, products };
  }
  return out;
}

function cleanDelivery(d: z.infer<typeof deliverySchema>): DeliverySettings {
  const fix = (s: { charge: number; free: boolean; active: boolean }) => ({
    charge: s.free ? 0 : s.charge,
    free: s.free,
    active: s.active,
  });
  const out: DeliverySettings = {};
  if (d.zones) out.zones = Object.fromEntries(entries(d.zones).map(([k, v]) => [k, fix(v)]));
  if (d.halls)
    out.halls = Object.fromEntries(
      entries(d.halls).map(([k, v]) => [
        k,
        { ...fix(v), ...(d.hall_shared && v.own_charge ? { own_charge: true } : {}) },
      ]),
    );
  if (d.hall_shared) {
    // One charge for every hall: kept on its own and copied onto each hall, so any
    // reader of `halls` sees the same number checkout charges.
    const shared = {
      charge: d.hall_shared.free ? 0 : d.hall_shared.charge,
      free: d.hall_shared.free,
    };
    out.hall_shared = shared;
    out.halls = Object.fromEntries(
      HALLS.map((h) => {
        const own = out.halls?.[h.key];
        // a hall the seller set apart keeps its own charge
        if (own?.own_charge) return [h.key, own];
        return [h.key, { ...shared, active: d.halls?.[h.key]?.active ?? true }];
      }),
    );
  } else out.hall_shared = null;
  out.custom = (d.custom ?? []).map((c) => ({
    id: c.id ?? newId(),
    name: c.name.replace(/\s+/g, " "),
    ...fix(c),
  }));
  out.pickup = d.pickup ?? true;
  out.others_note = d.zones?.["others"]?.active ? (d.others_note ?? "").replace(/\s+/g, " ") : null;
  return out;
}

/** At most 500 words; existing longer descriptions are kept until the seller edits them. */
function storeDescriptionSchema(minChars: number) {
  return z
    .string()
    .trim()
    .min(minChars)
    .superRefine((v, ctx) => {
      const problem = storeDescriptionProblem(v);
      if (problem) ctx.addIssue({ code: z.ZodIssueCode.custom, message: problem });
    });
}

const storeSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: storeDescriptionSchema(STORE_DESC_MIN_CHARS),
  category: z.enum(STORE_CATEGORIES),
  /** Required when the category is "Others": the seller's own category name. */
  category_other: z.string().max(100).nullable().optional(),
  contact_number: z.string().trim().min(6).max(20),
  logo_url: z.string().url().nullable().optional(),
  whatsapp: whatsappSchema.optional(),
  payment_methods: paymentMethodsSchema.optional(),
  contact_links: contactLinksSchema.optional(),
  delivery: deliverySchema.optional(),
  /** The seller confirmed the Platform Fee popup; the time is set by the server. */
  platform_fee_ack: z.literal(true).optional(),
});

sellerRouter.post("/store", async (req, res) => {
  const u = me(req);
  const seller = await sellerOf(u.id);
  if (!seller) throw badRequest("Create your seller account first");
  const body = parse(storeSchema, req.body);
  const now = new Date();
  const store: StoreDoc = {
    _id: newId(),
    seller_id: seller._id,
    user_id: u.id,
    university_slug: seller.university_slug,
    name: body.name,
    description: body.description,
    category: body.category,
    category_other: customCategoryName(
      body.category,
      body.category_other,
      OTHER_STORE_CATEGORY,
      STORE_CATEGORIES.filter((c) => c !== OTHER_STORE_CATEGORY),
    ),
    contact_number: body.contact_number,
    logo_path: body.logo_url
      ? await withinUploadLimit(assertOwnImageUrl(body.logo_url, "store-logo", u.id))
      : null,
    status: "pending",
    rejection_reason: null,
    approved_at: null,
    featured_university_slug: null,
    whatsapp: body.whatsapp ?? null,
    payment_methods: body.payment_methods ? cleanPaymentMethods(body.payment_methods) : {},
    contact_links: body.contact_links ? cleanContactLinks(body.contact_links, null) : null,
    delivery: body.delivery ? cleanDelivery(body.delivery) : null,
    setup_prompt_seen_at: null,
    platform_fee_acknowledged_at: body.platform_fee_ack ? now : null,
    created_at: now,
    updated_at: now,
  };
  try {
    await db().store.create({ data: storeRows.data(store) });
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, "You already have a store");
    throw err;
  }
  res.status(201).json(toApi(store));
});

/**
 * Sellers edit their own store's details, contact links, delivery zones and payment
 * numbers, at any time (also while the store is pending review). The category can be
 * changed until the store is approved; after that it's admin-managed, like the university.
 */
sellerRouter.patch("/store", async (req, res) => {
  const u = me(req);
  const store = await requireStore(u.id);
  const body = parse(
    z.object({
      name: z.string().trim().min(2).max(60).optional(),
      description: storeDescriptionSchema(1).optional(),
      // Checked below: only a store that isn't approved yet may change its category.
      category: z.string().max(60).optional(),
      category_other: z.string().max(100).nullable().optional(),
      contact_number: z.string().trim().min(6).max(20).optional(),
      logo_url: z.string().url().nullable().optional(),
      whatsapp: whatsappSchema.optional(),
      payment_methods: paymentMethodsSchema.optional(),
      contact_links: contactLinksSchema.optional(),
      delivery: deliverySchema.optional(),
      delivery_time: deliveryTimeSchema.optional(),
    }),
    req.body,
  );
  // Only the signed-in seller's own store is ever read or changed here.
  const set: Partial<StoreDoc> = { updated_at: new Date() };
  // Once approved, the category is admin-managed: changes to it are ignored.
  const categoryEditable = store.status !== "approved" && store.status !== "suspended";
  if (categoryEditable && body.category !== undefined) {
    if (!(STORE_CATEGORIES as readonly string[]).includes(body.category))
      throw badRequest("Category is invalid.");
    set.category = body.category as StoreDoc["category"];
  }
  if (categoryEditable && (body.category !== undefined || body.category_other !== undefined)) {
    const category = (set.category ?? store.category) as (typeof STORE_CATEGORIES)[number];
    set.category_other = customCategoryName(
      category,
      body.category_other ?? store.category_other ?? null,
      OTHER_STORE_CATEGORY,
      STORE_CATEGORIES.filter((c) => c !== OTHER_STORE_CATEGORY),
    );
  }
  if (body.contact_links !== undefined)
    set.contact_links = cleanContactLinks(body.contact_links, store.contact_links);
  if (body.delivery !== undefined) set.delivery = cleanDelivery(body.delivery);
  if (body.delivery_time !== undefined)
    set.delivery_time = await cleanDeliveryTime(
      body.delivery_time,
      store,
      set.delivery !== undefined ? set.delivery : store.delivery,
    );
  if (body.whatsapp !== undefined) set.whatsapp = body.whatsapp;
  if (body.payment_methods !== undefined)
    set.payment_methods = cleanPaymentMethods(body.payment_methods);
  if (body.name !== undefined) set.name = body.name;
  if (body.description !== undefined) set.description = body.description;
  if (body.contact_number !== undefined) set.contact_number = body.contact_number;
  if (body.logo_url !== undefined)
    set.logo_path = body.logo_url
      ? await withinUploadLimit(assertOwnImageUrl(body.logo_url, "store-logo", u.id))
      : null;
  await db().store.update({ where: { id: store._id }, data: storeRows.patch(set) });
  // Listings are found by their store's name too.
  if (body.name !== undefined) forgetMarketplaceSearch(store.university_slug);
  res.json({ ok: true });
});

/** The one-time "Set Up Your Store" prompt was answered (Set Up Now or Maybe Later). */
sellerRouter.post("/store/setup-prompt", async (req, res) => {
  const u = me(req);
  await requireStore(u.id);
  await db().store.updateMany({
    where: { user_id: u.id, setup_prompt_seen_at: null },
    data: { setup_prompt_seen_at: new Date() },
  });
  res.json({ ok: true });
});

sellerRouter.patch("/settings", async (req, res) => {
  const u = me(req);
  const body = parse(
    z.object({
      order_email_enabled: z.boolean(),
      notification_email: z
        .string()
        .trim()
        .max(254)
        .nullable()
        .refine((v) => !v || isValidEmail(v), "Enter a valid e-mail address"),
    }),
    req.body,
  );
  const r = await db().seller.updateMany({
    where: { user_id: u.id },
    data: {
      order_email_enabled: body.order_email_enabled,
      notification_email: body.notification_email || null,
      updated_at: new Date(),
    },
  });
  if (r.count === 0) throw notFound("Seller account not found");
  res.json({ ok: true });
});

sellerRouter.get("/identity", async (req, res) => {
  const identity = await db().sellerIdentity.findFirst({
    where: { user_id: me(req).id },
    select: { student_id: true },
  });
  res.json({ student_id: identity?.student_id ?? null });
});

// ---- Products ---------------------------------------------------------------

/** A listed category's slug or display name (any case), stored as the slug. */
const productCategory = z
  .string()
  .trim()
  .min(1, "Pick a category.")
  .max(60)
  .transform((value, ctx) => {
    const slug = toProductCategory(value);
    if (slug) return slug;
    ctx.addIssue({ code: "custom", message: "Pick one of the listed categories, or Others." });
    return z.NEVER;
  });

const productSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    category: productCategory,
    /** Required when the category is "others": the seller's own category name. */
    category_other: z.string().max(100).nullable().optional(),
    /** Subcategory and item type (shared/categoryTree.ts): required for Home & Living. */
    subcategory: z.string().max(60).nullable().optional(),
    item_type: z.string().max(60).nullable().optional(),
    price: z.number().min(0).max(10_000_000),
    original_price: z.number().min(0).max(10_000_000).nullable().optional(),
    condition: z.enum(PRODUCT_CONDITIONS),
    description: z.string().trim().max(2000).default(""),
    images: z.array(z.string().url()).max(6).default([]),
    in_stock: z.boolean().default(true),
    is_active: z.boolean().optional(),
    online_payment: z.boolean().optional(),
  })
  .merge(variantFieldsSchema);

const VARIANT_KEYS = [
  "product_type",
  "variant_pricing",
  "variant_options",
  "variants",
  "size_chart",
] as const;

const roundMoney = (n: number) => Math.round(n * 100) / 100;

/** The subcategory / item type a product keeps; 400 when they don't fit its category. */
function productHierarchy(category: string, sub: unknown, item: unknown) {
  const check = checkHierarchy(
    category,
    typeof sub === "string" ? sub : null,
    typeof item === "string" ? item : null,
  );
  if ("error" in check) throw badRequest(check.error);
  return check;
}

/** Weight pricing is for cotton-filled items only (never forced on anything else). */
function checkCottonPricing(
  productType: string | undefined,
  category: string,
  item: string | null,
) {
  if (productType === COTTON_TYPE && !allowsCottonWeight(category, item))
    throw badRequest(
      "Pricing by cotton weight is for cotton-filled items, e.g. a cotton mattress or pillow.",
    );
}

/** An original price is optional, but when present it must exceed the selling price. */
export function checkOriginalPrice(
  price: number,
  original: number | null | undefined,
): number | null {
  if (original === null || original === undefined) return null;
  if (!(original > price))
    throw badRequest("Original price must be greater than the selling price");
  return roundMoney(original);
}

sellerRouter.get("/products", async (req, res) => {
  const store = await storeOf(me(req).id);
  if (!store) return res.json([]);
  const list = productRows.docs(
    await db().product.findMany({
      where: { store_id: store._id },
      include: PRODUCT_INCLUDE,
      orderBy: { created_at: "desc" },
    }),
  );
  return res.json(list.map((p) => toApi(p)));
});

sellerRouter.post("/products", async (req, res) => {
  const u = me(req);
  const store = await requireStore(u.id);
  const body = parse(productSchema, req.body);
  const hierarchy = productHierarchy(body.category, body.subcategory, body.item_type);
  checkCottonPricing(body.product_type, body.category, hierarchy.item_type);
  const now = new Date();
  const product: ProductDoc = {
    _id: newId(),
    store_id: store._id,
    user_id: u.id,
    university_slug: store.university_slug,
    name: body.name,
    category: body.category,
    category_other: customCategoryName(
      body.category,
      body.category_other,
      OTHER_PRODUCT_CATEGORY,
      LISTED_PRODUCT_CATEGORIES,
    ),
    ...hierarchy,
    price: roundMoney(body.price),
    original_price: checkOriginalPrice(roundMoney(body.price), body.original_price),
    condition: body.condition,
    description: body.description,
    images: await withinUploadLimit(
      body.images.map((url) => assertOwnImageUrl(url, "product", u.id)),
    ),
    in_stock: body.in_stock,
    is_active: body.is_active ?? true,
    online_payment: body.online_payment ?? false,
    featured_university_slug: null,
    ...normalizeVariants(body),
    created_at: now,
    updated_at: now,
  };
  // With variants, availability follows their stock (never the client's toggle).
  if (product.variants!.length > 0) product.in_stock = variantsInStock(product.variants!);
  await db().product.create({ data: productRows.data(product) });
  forgetMarketplaceSearch(product.university_slug);
  res.status(201).json(toApi(product));
});

sellerRouter.patch("/products/:id", async (req, res) => {
  const u = me(req);
  const body = parse(productSchema.partial(), req.body);
  const set: Partial<ProductDoc> = { updated_at: new Date() };
  for (const key of [
    "name",
    "category",
    "condition",
    "description",
    "in_stock",
    "is_active",
    "online_payment",
  ] as const) {
    if (body[key] !== undefined) (set as Record<string, unknown>)[key] = body[key];
  }
  if (body.price !== undefined) set.price = roundMoney(body.price);
  const touchesVariants = VARIANT_KEYS.some((k) => body[k] !== undefined);
  // A category or its custom name alone is checked against the other one already saved.
  const oneCategoryField = (body.category === undefined) !== (body.category_other === undefined);
  const touchesHierarchy =
    body.category !== undefined || body.subcategory !== undefined || body.item_type !== undefined;
  const current =
    touchesHierarchy ||
    body.price !== undefined ||
    body.original_price !== undefined ||
    touchesVariants ||
    body.in_stock !== undefined ||
    oneCategoryField
      ? productRows.maybe(
          await db().product.findFirst({
            where: { id: String(req.params["id"] ?? ""), user_id: u.id },
            include: PRODUCT_INCLUDE,
          }),
        )
      : null;
  if (body.category !== undefined || body.category_other !== undefined) {
    if (oneCategoryField && !current) throw notFound("Product not found");
    const category = body.category ?? current!.category;
    set.category_other = customCategoryName(
      category,
      body.category_other !== undefined ? body.category_other : current?.category_other,
      OTHER_PRODUCT_CATEGORY,
      LISTED_PRODUCT_CATEGORIES,
    );
  }
  if (touchesHierarchy || touchesVariants) {
    if (!current) throw notFound("Product not found");
    const category = body.category ?? current.category;
    const h = productHierarchy(
      category,
      body.subcategory !== undefined ? body.subcategory : current.subcategory,
      body.item_type !== undefined ? body.item_type : current.item_type,
    );
    set.subcategory = h.subcategory;
    set.item_type = h.item_type;
    checkCottonPricing(body.product_type ?? current.product_type, category, h.item_type);
  }
  if (touchesVariants && current) {
    const v = normalizeVariants(
      {
        product_type: body.product_type ?? current.product_type,
        variant_pricing: body.variant_pricing ?? current.variant_pricing,
        variant_options: body.variant_options ?? current.variant_options ?? [],
        variants: body.variants ?? current.variants ?? [],
        size_chart: body.size_chart !== undefined ? body.size_chart : (current.size_chart ?? null),
      },
      current.variants ?? [],
    );
    Object.assign(set, v);
  }
  if (current) {
    const variants = set.variants ?? current.variants ?? [];
    if (variants.length > 0) set.in_stock = variantsInStock(variants);
  }
  if (body.price !== undefined || body.original_price !== undefined) {
    if (!current) throw notFound("Product not found");
    const price = set.price ?? current.price;
    const original =
      body.original_price !== undefined ? body.original_price : current.original_price;
    // Lowering a "was" price below the new selling price would fake a discount: reject.
    set.original_price = checkOriginalPrice(price, original);
  }
  if (body.images !== undefined)
    set.images = await withinUploadLimit(
      body.images.map((url) => assertOwnImageUrl(url, "product", u.id)),
    );
  // The owner check is part of the update's own condition (id + user_id).
  const updated = await db()
    .product.update({
      where: { id: String(req.params["id"] ?? ""), user_id: u.id },
      data: productRows.patch(set),
      select: { university_slug: true },
    })
    .catch((err: unknown) => {
      if (isNotFound(err)) return null;
      throw err;
    });
  if (!updated) throw notFound("Product not found");
  forgetMarketplaceSearch(updated.university_slug);
  res.json({ ok: true });
});

sellerRouter.delete("/products/:id", async (req, res) => {
  const removed = await db()
    .product.delete({
      where: { id: String(req.params["id"] ?? ""), user_id: me(req).id },
      select: { university_slug: true },
    })
    .catch((err: unknown) => {
      if (isNotFound(err)) return null;
      throw err;
    });
  if (!removed) throw notFound("Product not found");
  forgetMarketplaceSearch(removed.university_slug);
  res.json({ ok: true });
});

// ---- Orders & reviews -------------------------------------------------------

sellerRouter.get("/orders", async (req, res) => {
  const orders = orderRows.docs(
    await db().order.findMany({
      where: { seller_user_id: me(req).id },
      include: ORDER_INCLUDE,
      orderBy: { created_at: "desc" },
      take: 500,
    }),
  );
  res.json(orders.map(orderToApi));
});

sellerRouter.post("/orders/:id/status", async (req, res) => {
  const u = me(req);
  const { status } = parse(
    z.object({ status: z.enum(ORDER_STATUSES as [string, ...string[]]) }),
    req.body,
  );
  const order = orderRows.maybe(
    await db().order.findFirst({
      where: { id: String(req.params["id"] ?? ""), seller_user_id: u.id },
      include: ORDER_INCLUDE,
    }),
  );
  if (!order) throw notFound("Order not found");
  const next = status as OrderStatus;
  const current = normalizeOrderStatus(order.status); // old pending/processing/shipped = confirmed
  if (current === next && order.status === next) return res.json(orderToApi(order));
  if (!canMoveOrder(current, next)) {
    throw new HttpError(409, `This order is already ${current} and cannot be changed`);
  }
  // An online payment must be checked before the goods are handed over.
  if (next === "delivered" && order.payment?.status === "pending_verification") {
    throw new HttpError(
      409,
      "Verify or reject the buyer's bKash/Nagad payment before marking this order delivered",
    );
  }
  // Compare-and-set so two tabs can't race each other (and a payment submitted
  // meanwhile can't slip past the check above).
  const changed = await db().order.updateMany({
    where: {
      id: order._id,
      status: order.status,
      ...(next === "delivered" ? { AND: [paymentStatusNot("pending_verification")] } : {}),
    },
    data: {
      status: next,
      updated_at: new Date(),
      ...(next === "delivered" ? { delivered_at: new Date() } : {}),
    },
  });
  const updated = changed.count
    ? orderRows.maybe(
        await db().order.findUnique({ where: { id: order._id }, include: ORDER_INCLUDE }),
      )
    : null;
  if (!updated) throw new HttpError(409, "The order changed meanwhile — refresh and try again");
  // The compare-and-set above makes this run once per order.
  if (next === "cancelled") await restockOrder(updated);
  await notifyStatusChange(updated, next);
  return res.json(orderToApi(updated));
});

/**
 * The seller confirms (or rejects, with a reason) a buyer's bKash/Nagad payment after
 * checking the TrxID in their own wallet. Nothing else ever marks an order as paid.
 */
sellerRouter.post("/orders/:id/payment", async (req, res) => {
  const u = me(req);
  const body = parse(
    z.object({
      action: z.enum(["verify", "reject"]),
      reason: z
        .string()
        .max(REJECTION_REASON_MAX + 50)
        .optional(),
    }),
    req.body,
  );
  let reason: string | null = null;
  if (body.action === "reject") {
    const problem = rejectionReasonProblem(body.reason);
    if (problem) throw badRequest(problem);
    reason = body.reason!.trim().replace(/\s+/g, " ");
  }
  const updated = await decidePayment(
    String(req.params["id"] ?? ""),
    { sellerUserId: u.id },
    body.action,
    reason,
  );
  res.json(orderToApi(updated));
});

// ---- Payment verification page ---------------------------------------------

/** This seller's online-payment orders in one state, with the count of every state. */
sellerRouter.get("/payment-verifications", async (req, res) => {
  const u = me(req);
  const { status } = parse(
    z.object({ status: z.enum(VERIFICATION_STATUSES).default("pending_verification") }),
    req.query,
  );
  const scope = { seller_user_id: u.id };
  const [counts, orders] = await Promise.all([
    verificationCounts(scope),
    db()
      .order.findMany({
        where: { AND: [scope, ONLINE_PAYMENT, paymentStatusIs(status)] },
        include: ORDER_INCLUDE,
        orderBy: status === "pending_verification" ? { created_at: "asc" } : { updated_at: "desc" },
        take: 300,
      })
      .then(orderRows.docs),
  ]);
  const names = await storeNames(orders.map((o) => o.store_id));
  const out: PaymentVerificationList = {
    counts,
    items: orders.map((o) => verificationItem(o, names.get(o.store_id) ?? "")),
  };
  res.json(out);
});

/** One payment in full: transaction details, the screenshot and its history. */
sellerRouter.get("/payment-verifications/:orderId", async (req, res) => {
  const u = me(req);
  const order = orderRows.maybe(
    await db().order.findFirst({
      where: {
        AND: [{ id: String(req.params["orderId"] ?? ""), seller_user_id: u.id }, ONLINE_PAYMENT],
      },
      include: ORDER_INCLUDE,
    }),
  );
  if (!order) throw notFound("Payment not found");
  const names = await storeNames([order.store_id]);
  res.json(await verificationDetail(order, names.get(order.store_id) ?? ""));
});

/** Start of the current calendar month in Bangladesh time (UTC+6, no DST). */
export function dhakaMonthStart(now = new Date()): Date {
  const dhaka = new Date(now.getTime() + 6 * 3600_000);
  return new Date(Date.UTC(dhaka.getUTCFullYear(), dhaka.getUTCMonth(), 1) - 6 * 3600_000);
}

/**
 * Earnings come only from this seller's delivered orders — never pending or cancelled —
 * minus any refund recorded on them (the same rule the platform fee uses).
 */
sellerRouter.get("/earnings", async (req, res) => {
  const u = me(req);
  const orders = orderRows.docs(
    await db().order.findMany({
      where: { seller_user_id: u.id, status: { not: "cancelled" } },
      include: ORDER_INCLUDE,
      orderBy: { created_at: "desc" },
    }),
  );
  const delivered = orders.filter((o) => o.status === "delivered");
  const deliveredAt = (o: (typeof orders)[number]) => o.delivered_at ?? o.updated_at;
  const monthStart = dhakaMonthStart();
  const money = (n: number) => Math.round(n * 100) / 100;
  const out: SellerEarnings = {
    total_earnings: money(delivered.reduce((n, o) => n + netSales(o), 0)),
    this_month: money(
      delivered.filter((o) => deliveredAt(o) >= monthStart).reduce((n, o) => n + netSales(o), 0),
    ),
    delivered_orders: delivered.length,
    awaiting_delivery: money(
      orders.filter((o) => o.status !== "delivered").reduce((n, o) => n + o.subtotal, 0),
    ),
    transactions: delivered
      .sort((a, b) => deliveredAt(b).getTime() - deliveredAt(a).getTime())
      .slice(0, 200)
      .map((o) => ({
        order_id: o._id,
        delivered_at: deliveredAt(o).toISOString(),
        customer_name: o.customer_name,
        items: o.items.map((i) => ({
          product_name: i.product_name,
          quantity: i.quantity,
          line_total: i.line_total,
        })),
        amount: netSales(o),
        refunded: o.refunded_amount ?? 0,
      })),
  };
  res.json(out);
});

/** The store's auto-reply settings (off with the default text until the seller saves). */
sellerRouter.get("/auto-reply", async (req, res) => {
  const store = await requireStore(me(req).id);
  const out: AutoReplySettings & { default_message: string } = {
    enabled: store.auto_reply?.enabled ?? false,
    message: store.auto_reply?.message || DEFAULT_AUTO_REPLY,
    default_message: DEFAULT_AUTO_REPLY,
  };
  res.json(out);
});

sellerRouter.put("/auto-reply", async (req, res) => {
  const store = await requireStore(me(req).id);
  const body = parse(
    z.object({
      enabled: z.boolean(),
      message: z
        .string()
        .trim()
        .min(1, "Write the auto-reply message")
        .max(AUTO_REPLY_MAX, `Keep the message under ${AUTO_REPLY_MAX} characters`),
    }),
    req.body,
  );
  await db().store.update({
    where: { id: store._id },
    data: storeRows.patch({
      auto_reply: { enabled: body.enabled, message: body.message },
      updated_at: new Date(),
    }),
  });
  res.json({ enabled: body.enabled, message: body.message, default_message: DEFAULT_AUTO_REPLY });
});

/** Analytics for the seller's own store. */
sellerRouter.get("/analytics", async (req, res) => {
  const store = await requireStore(me(req).id);
  const range = parse(z.enum(ANALYTICS_RANGES), String(req.query["range"] ?? "30d"));
  res.json(await sellerAnalytics(store._id, range));
});

/** Followers of the seller's own store, counted from the follow records. */
sellerRouter.get("/followers", async (req, res) => {
  const store = await storeOf(me(req).id);
  res.json({
    follower_count: store ? await db().storeFollow.count({ where: { store_id: store._id } }) : 0,
  });
});

sellerRouter.get("/reviews", async (req, res) => {
  const products = await db().product.findMany({
    where: { user_id: me(req).id },
    select: { id: true, name: true },
  });
  const nameById = new Map(products.map((p) => [p.id, p.name]));
  const reviews = reviewRows.docs(
    await db().review.findMany({
      where: { product_id: { in: [...nameById.keys()] } },
      orderBy: { created_at: "desc" },
      take: 300,
    }),
  );
  const out: SellerReview[] = reviews.map((r) => ({
    id: r._id,
    author: r.author_name || "CampusCart buyer",
    rating: r.rating,
    comment: r.comment,
    created_at: r.created_at.toISOString(),
    product_id: r.product_id,
    product_name: nameById.get(r.product_id) ?? "Product",
  }));
  res.json(out);
});
