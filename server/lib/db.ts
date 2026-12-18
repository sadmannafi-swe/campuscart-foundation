import type { ProductVariant, SizeChart, VariantDimension } from "../../shared/variants";
import type { AutoReplySettings, OrderPayment, PaymentMethods } from "../../shared/sellerPayments";
import type { PaymentHistoryAction } from "../../shared/paymentVerification";
import type {
  BashaFacilities,
  BashaRoommate,
  BashaStatus,
  BashaType,
  BloodGroup,
  BloodRequestStatus,
  ChatKind,
  ComplaintAction,
  ComplaintCategory,
  ComplaintStatus,
  ComplaintTarget,
  ContactPreference,
  InvoiceStatus,
  PaymentMethod,
  PaymentType,
  PromotionPackageId,
  PromotionStatus,
  StoreStatus,
  SubmissionStatus,
  DonorAvailability,
  Moderation,
  PreOwnedCondition,
  PreOwnedPriceType,
  PreOwnedStatus,
  ReportReason,
  ReportStatus,
  ReportTarget,
  OrderStatus,
  RefundEntryKind,
} from "../../shared/types";
import { UNIVERSITIES } from "../../shared/universities";
import type { DeliverySettings, FulfillmentMethod } from "../../shared/delivery";
import type {
  DeliveryTimeSettings,
  OrderDeliveryPromise,
  SameDayArrangement,
} from "../../shared/deliveryTime";
import type { StoreContactLinks } from "../../shared/storeContact";
import type { AccountRole, StaffProfile, StaffRole } from "../../shared/roles";
import { getPrisma, json, Prisma, type Db, type Tx } from "./prisma";

/**
 * Data access: PostgreSQL through Prisma (server/lib/prisma.ts, prisma/schema.prisma).
 *
 * The server keeps the document types it had on MongoDB (`_id`, numbers for money,
 * optional fields absent when unset, Dates), so business logic and API responses are
 * unchanged. Each table has a mapper below that turns rows into those documents and
 * documents into row data.
 */
export {
  PRODUCTION_DB_NAME,
  PreviewDatabaseError,
  databaseName,
  databaseMisconfigured,
  isNotFound,
  isUniqueViolation,
  json,
  num,
  numOrNull,
  Prisma,
} from "./prisma";
export type { Db, Tx } from "./prisma";

/** The Prisma client (one per process; see server/lib/prisma.ts). */
export const db = () => getPrisma();

// ---- Transactions ------------------------------------------------------------------

/** Serialization failures and deadlocks: the transaction can simply be run again. */
function isRetryable(err: unknown): boolean {
  const e = err as { code?: string; message?: string; meta?: unknown };
  if (e?.code === "P2034") return true;
  const text = `${e?.message ?? ""} ${JSON.stringify(e?.meta ?? {})}`;
  return /40001|40P01|could not serialize|deadlock detected/i.test(text);
}

/**
 * Runs `fn` in one transaction (REPEATABLE READ: like MongoDB's snapshot transactions,
 * two transactions that update the same row conflict and the later one is retried).
 * Like MongoDB's `withTransaction`, a conflicting attempt is retried a few times.
 */
export async function withTx<T>(fn: (tx: Tx) => Promise<T>, attempts = 5): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await getPrisma().$transaction(fn, {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        maxWait: 10_000,
        timeout: 20_000,
      });
    } catch (err) {
      if (i >= attempts || !isRetryable(err)) throw err;
      await new Promise((r) => setTimeout(r, 15 * i + Math.random() * 25));
    }
  }
}

/** `tx` when given, else the shared client: helpers that may run inside a transaction. */
export const dbOr = (tx?: Db): Db => tx ?? getPrisma();

// ---- Collection documents (string ids, Date timestamps) -------------------

export interface SellerDoc {
  _id: string;
  user_id: string;
  university_slug: string;
  full_name: string;
  email: string;
  phone: string;
  department: string;
  batch: string;
  avatar_path: string | null;
  status: "pending" | "approved" | "rejected" | "suspended";
  order_email_enabled: boolean;
  notification_email: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface SellerIdentityDoc {
  _id: string; // seller id
  user_id: string;
  student_id: string;
  student_id_image: string | null; // Cloudinary public_id (authenticated)
  created_at: Date;
}

export interface StoreDoc {
  _id: string;
  seller_id: string;
  user_id: string;
  university_slug: string;
  name: string;
  description: string;
  category: string;
  /** The seller's own category name when `category` is "Others" (absent on older stores). */
  category_other?: string | null;
  contact_number: string;
  logo_path: string | null;
  status: "pending" | "approved" | "rejected" | "suspended";
  rejection_reason: string | null;
  approved_at: Date | null;
  featured_university_slug: string | null;
  /** Present only while unpublished because a platform fee is overdue (cleared on payment). */
  fee_suspension?: {
    previous_status: StoreStatus;
    invoice_ids: string[];
    suspended_at: Date;
  } | null;
  /** Optional WhatsApp number: the 10 digits after the fixed +880. */
  whatsapp?: string | null;
  /** Optional bKash / Nagad accounts buyers pay into (owner + admins only, and buyers at checkout). */
  payment_methods?: PaymentMethods | null;
  /** Automatic first reply to new buyer conversations (off when absent). */
  auto_reply?: AutoReplySettings | null;
  /** Public contact details and social links the seller chose to show (all optional). */
  contact_links?: StoreContactLinks | null;
  /** Delivery zones, charges and pickup (absent = every default zone, free; pickup on). */
  delivery?: DeliverySettings | null;
  /** Guaranteed delivery days, delay notice and same-day delivery (shared/deliveryTime.ts). */
  delivery_time?: DeliveryTimeSettings | null;
  /** When the seller answered the one-time "Set Up Your Store" prompt. */
  setup_prompt_seen_at?: Date | null;
  /** When the seller confirmed the Platform Fee popup before creating the store. */
  platform_fee_acknowledged_at?: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface ProductDoc {
  _id: string;
  store_id: string;
  user_id: string;
  university_slug: string;
  name: string;
  category: string;
  /** The seller's own category name when `category` is "others" (absent on older listings). */
  category_other?: string | null;
  /** Subcategory and item type slugs (shared/categoryTree.ts); Home & Living only. */
  subcategory?: string | null;
  item_type?: string | null;
  price: number;
  /** Optional "was" price; when set it is always greater than `price`. */
  original_price?: number | null;
  condition: string;
  description: string;
  images: string[];
  in_stock: boolean;
  is_active: boolean;
  featured_university_slug: string | null;
  /** Smart-field template (shared/variants PRODUCT_TYPES); absent on older products. */
  product_type?: string;
  /** Option dimensions (≤3). Empty/absent = a simple product without variants. */
  variant_options?: VariantDimension[];
  /** Sellable combinations with their own price/stock. Stock is decremented at checkout. */
  variants?: ProductVariant[];
  size_chart?: SizeChart | null;
  /** "same": every variant costs the product price; "per_variant": each may differ. */
  variant_pricing?: "same" | "per_variant";
  /** Buyers may pay this product online with the store's bKash/Nagad (absent = COD only). */
  online_payment?: boolean;
  /**
   * Set only by admins. "hidden" takes the listing out of the marketplace (lists, search,
   * chat, promotions, checkout) whatever the seller does. Absent = visible.
   */
  moderation?: Moderation;
  /** Why an admin hid it (shown to the seller, never to the public). */
  moderation_reason?: string | null;
  moderated_at?: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface OrderItemDoc {
  id: string;
  product_id: string | null;
  product_name: string;
  product_image: string | null;
  unit_price: number;
  quantity: number;
  line_total: number;
  /** Set when the buyer chose a variant: its id, label and options at purchase time. */
  variant_id?: string | null;
  variant_label?: string | null;
  variant_options?: Record<string, string> | null;
}

export interface OrderRefundDoc {
  id: string;
  kind: RefundEntryKind;
  /** Always positive; a correction lowers `refunded_amount` by this much. */
  amount: number;
  note: string;
  actor_id: string;
  at: Date;
}

export interface OrderDoc {
  _id: string;
  buyer_id: string;
  store_id: string;
  seller_id: string;
  seller_user_id: string;
  university_slug: string;
  customer_name: string;
  customer_phone: string;
  delivery_address: string;
  note: string;
  subtotal: number;
  /** This store's delivery charge, set by the server from the store's zones. */
  shipping_fee: number;
  total: number;
  /** Delivery or pickup and the zone chosen; absent on older orders (delivery). */
  fulfillment?: OrderFulfillment;
  /** The delivery promise when it was placed; absent on older orders. */
  delivery_promise?: OrderDeliveryPromise;
  /** Same-day delivery agreed by buyer and seller after the order was placed. */
  same_day?: Omit<SameDayArrangement, "requested_at" | "answered_at"> & {
    requested_at: Date;
    answered_at: Date | null;
  };
  status: OrderStatus;
  /** Set when the seller marks the order delivered (earnings date). */
  delivered_at?: Date | null;
  /** Part of the subtotal given back to the buyer; deducted from fee-eligible sales. */
  refunded_amount?: number | null;
  /**
   * How `refunded_amount` came about: one entry per admin action, oldest first. Admins
   * only (the notes can mention payment details); see server/routes/adminRefunds.ts.
   */
  refunds?: OrderRefundDoc[];
  items: OrderItemDoc[];
  /** How the buyer pays; absent on older orders (cash on delivery). */
  payment?: Omit<OrderPayment, "submitted_at" | "verified_at" | "rejected_at" | "has_proof"> & {
    submitted_at?: Date | null;
    verified_at?: Date | null;
    /** The seller (user id) who verified it. */
    verified_by?: string | null;
    rejected_at?: Date | null;
    rejected_by?: string | null;
    /** Cloudinary public_id of the buyer's private payment screenshot. */
    proof_id?: string | null;
    /** Every action on the payment, oldest first (never rewritten). */
    history?: PaymentHistoryDoc[];
  };
  /** "<wallet>:<TrxID>" — unique, so one transaction can't pay for two orders. */
  payment_trx_key?: string;
  created_at: Date;
  updated_at: Date;
}

export interface PaymentHistoryDoc {
  action: PaymentHistoryAction;
  actor: "buyer" | "seller" | "admin";
  actor_id: string;
  note: string | null;
  at: Date;
}

export interface OrderFulfillment {
  method: FulfillmentMethod;
  zone_key: string | null;
  zone_name: string | null;
  hall: string | null;
  /**
   * Snapshot of the charge when the order was placed (the store's settings may change
   * later; the order keeps this). Absent on orders placed before it was recorded.
   */
  charge?: number;
  free?: boolean;
  rule?: import("../../shared/delivery").ChargeRule;
}

export interface ReviewDoc {
  _id: string;
  order_id: string;
  product_id: string;
  buyer_id: string;
  author_name: string;
  rating: number;
  comment: string;
  created_at: Date;
}

export interface NotificationDoc {
  _id: string;
  user_id: string;
  /** Which side of the marketplace the alert is for (one user can be both). */
  audience: "buyer" | "seller";
  kind: string;
  title: string;
  body: string;
  order_id: string | null;
  read_at: Date | null;
  created_at: Date;
}

export interface ConversationDoc {
  _id: string;
  product_id: string;
  store_id: string;
  seller_user_id: string;
  buyer_id: string;
  university_slug: string;
  product_name: string;
  product_price: number;
  product_image: string | null;
  buyer_name: string;
  first_message_at: Date | null;
  last_message_at: Date | null;
  last_message_preview: string;
  created_at: Date;
  /** Missing on older rows = Marketplace product. Other kinds keep `product_id` = "<kind>:<id>". */
  kind?: ChatKind;
  context_id?: string | null;
  context_subtitle?: string | null;
  /** Set once when the store's auto-reply was sent (claims it: never twice). */
  auto_replied_at?: Date | null;
}

export interface MessageDoc {
  _id: string;
  conversation_id: string;
  sender_id: string;
  sender_role: "buyer" | "seller";
  body: string;
  read_at: Date | null;
  created_at: Date;
  /** True for the store's automatic reply (shown with an "Auto-reply" label). */
  auto_reply?: boolean;
  /** = conversation_id on auto-replies; unique, so a conversation has at most one. */
  auto_reply_key?: string;
}

export interface EmailJobDoc {
  _id: string;
  kind: "seller_new_order";
  order_id: string;
  to_email: string;
  status: "pending" | "sending" | "sent" | "failed";
  attempts: number;
  last_error: string | null;
  locked_at: Date | null;
  sent_at: Date | null;
  created_at: Date;
}

// ---- Campus modules ----------------------------------------------------------
// Each record points at its owner (Better Auth user id) and university; owner names
// are read from the user collection when needed instead of being copied here.

export interface PreOwnedDoc {
  _id: string;
  owner_id: string;
  university_slug: string;
  title: string;
  description: string;
  category: string;
  /** The owner's own category name when `category` is "Other" (absent on older listings). */
  category_other?: string | null;
  /** Subcategory and item type slugs (shared/categoryTree.ts); absent on older listings. */
  subcategory?: string | null;
  item_type?: string | null;
  price: number;
  /** Absent on older listings, which count as "fixed". */
  price_type?: PreOwnedPriceType;
  /** The price agreed when it was marked sold (owner only). */
  sold_price?: number | null;
  original_price: number | null;
  condition: PreOwnedCondition;
  images: string[];
  location: string;
  status: PreOwnedStatus;
  moderation: Moderation;
  sold_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface BloodRequestDoc {
  _id: string;
  owner_id: string;
  university_slug: string;
  patient_name: string | null;
  blood_group: BloodGroup;
  hospital_name: string;
  hospital_location: string;
  needed_on: Date;
  donors_needed: number;
  contact_preference: ContactPreference;
  contact_phone: string | null;
  description: string;
  status: BloodRequestStatus;
  moderation: Moderation;
  created_at: Date;
  updated_at: Date;
}

export interface DonorProfileDoc {
  _id: string;
  owner_id: string;
  university_slug: string;
  name: string;
  blood_group: BloodGroup;
  department: string;
  batch: string;
  location: string;
  contact_preference: ContactPreference;
  contact_phone: string | null;
  availability: DonorAvailability;
  moderation: Moderation;
  created_at: Date;
  updated_at: Date;
}

export interface BashaDoc {
  _id: string;
  owner_id: string;
  university_slug: string;
  title: string;
  type: BashaType;
  rent: number;
  advance: number | null;
  available_from: Date;
  area: string;
  address: string;
  address_public: boolean;
  map_url: string | null;
  images: string[];
  description: string;
  facilities: BashaFacilities;
  roommate: BashaRoommate | null;
  status: BashaStatus;
  moderation: Moderation;
  created_at: Date;
  updated_at: Date;
}

export interface EventDoc {
  _id: string;
  university_slug: string;
  title: string;
  description: string;
  banner_url: string;
  /** References to existing products (never copies), in the order the admin chose. */
  product_ids: string[];
  /** At most one active event per university. */
  is_active: boolean;
  created_by: string;
  created_at: Date;
  updated_at: Date;
}

// ---- Seller payments -------------------------------------------------------------

export interface PlatformInvoiceDoc {
  _id: string;
  store_id: string;
  seller_id: string;
  seller_user_id: string;
  billing_month: string; // YYYY-MM in Asia/Dhaka
  period_start: Date; // inclusive (never before the store was created)
  period_end: Date; // exclusive
  eligible_sales: number;
  order_count: number;
  commission_percent: number;
  fee: number;
  due_at: Date; // exclusive: the first instant of the 11th, Dhaka
  status: InvoiceStatus;
  overdue: boolean;
  paid_amount: number | null;
  paid_at: Date | null;
  payment_submission_id: string | null;
  verified_by: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface PaymentSubmissionDoc {
  _id: string;
  store_id: string;
  seller_id: string;
  seller_user_id: string;
  store_name: string;
  seller_name: string;
  seller_email: string;
  type: PaymentType;
  invoice_id: string | null;
  promotion_id: string | null;
  billing_month: string | null;
  package_id: PromotionPackageId | null;
  product_ids: string[];
  method: PaymentMethod;
  sender_phone: string;
  receiver_number: string;
  trx_id: string;
  expected_amount: number;
  submitted_amount: number;
  status: SubmissionStatus;
  /** "<type>:<obligation id>" while awaiting verification: one open payment per bill. */
  open_key?: string;
  /** "<method>:<TrxID>" unless rejected: a transaction can pay only one thing. */
  trx_key?: string;
  verified_amount: number | null;
  verified_by: string | null;
  verified_at: Date | null;
  rejection_reason: string | null;
  admin_note: string | null;
  submitted_at: Date;
  updated_at: Date;
}

export interface PromotionDoc {
  _id: string;
  store_id: string;
  seller_id: string;
  seller_user_id: string;
  university_slug: string;
  package_id: PromotionPackageId;
  package_name: string;
  price: number;
  duration_days: number;
  duration_hours: number;
  product_ids: string[];
  status: PromotionStatus;
  payment_submission_id: string | null;
  starts_at: Date | null;
  expires_at: Date | null;
  approved_by: string | null;
  approved_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface PaymentConfigDoc {
  _id: string; // "default"
  bkash_number: string;
  nagad_number: string;
  bkash_enabled: boolean;
  nagad_enabled: boolean;
  updated_by: string | null;
  updated_at: Date | null;
}

export interface PaymentAuditDoc {
  _id: string;
  actor_id: string; // admin user id, or "system"
  store_id: string | null;
  target_type: "invoice" | "submission" | "promotion" | "store" | "config";
  target_id: string | null;
  action: string;
  previous_status: string | null;
  new_status: string | null;
  note: string | null;
  created_at: Date;
}

/** Who did what in the admin console (moderation, featuring, events, sensitive views). */
export interface AdminAuditDoc {
  _id: string;
  actor_id: string;
  action: string;
  target_type: string;
  target_id: string | null;
  /** Short human-readable detail; never secrets or student IDs. */
  note: string | null;
  created_at: Date;
}

/** A buyer following a store: one document per (user, store), enforced by a unique index. */
export interface StoreFollowDoc {
  _id: string;
  user_id: string;
  store_id: string;
  created_at: Date;
}

export interface ReportDoc {
  _id: string;
  target_type: ReportTarget;
  target_id: string;
  reporter_id: string;
  reason: ReportReason;
  details: string;
  status: ReportStatus;
  reviewed_at: Date | null;
  created_at: Date;
}

/** One step in a marketplace complaint's history. */
export interface ComplaintHistoryDoc {
  action: ComplaintAction;
  /** The reporter or the admin who acted. */
  actor_id: string;
  /** Resolution note or internal admin note; never shown to the seller. */
  note: string | null;
  at: Date;
}

/**
 * A complaint about a product, a store or an order (`complaints`). Readable by the
 * reporter and admins only.
 */
export interface ComplaintDoc {
  _id: string;
  university_slug: string;
  target_type: ComplaintTarget;
  target_id: string;
  /** Name when filed (product, store or order number): the record may change or go away. */
  target_label: string;
  /** The store involved: the product's store, the store itself, or the order's store. */
  store_id: string | null;
  reporter_id: string;
  /** "seller" when the order's seller filed it (buyer and order reports); else absent. */
  reporter_role?: "buyer" | "seller";
  /** Seller's report about a buyer: the buyer's user id (admins only). */
  subject_user_id?: string;
  category: ComplaintCategory;
  description: string;
  status: ComplaintStatus;
  /**
   * "<reporter>:<type>:<target>" while open or in review, removed once closed. Unique, so
   * a reporter has at most one active complaint about the same thing.
   */
  open_key?: string;
  /** Shown to the reporter once resolved or dismissed. */
  resolution_note: string | null;
  history: ComplaintHistoryDoc[];
  closed_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

/**
 * An Admin or Moderator role given to an existing account, with its history: one
 * document per assignment. `active_key` (the user id) is set only while the role is
 * active, so a unique index allows one active role per account.
 */
export interface StaffRoleDoc {
  _id: string;
  user_id: string;
  email: string;
  role: StaffRole;
  status: "active" | "removed" | "resigned" | "replaced";
  active_key?: string;
  /** The admin who gave the role, or "system:…" for roles from before this history. */
  assigned_by: string;
  assigned_at: Date | null;
  ended_at: Date | null;
  ended_by: string | null;
  end_note: string | null;
  profile: StaffProfile | null;
  profile_completed_at: Date | null;
  updated_at: Date;
}

/** The account type a signed-in session is using (Buyer, Seller, Admin, Moderator). */
export interface SessionRoleDoc {
  /** Better Auth session id */
  _id: string;
  user_id: string;
  role: AccountRole;
  expires_at: Date;
  updated_at: Date;
}

/** A Better Auth user row as the app reads it (`_id` = Better Auth's user id). */
export interface UserDoc {
  _id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image?: string | null;
  createdAt: Date;
  updatedAt: Date;
  role?: string | null;
  banned?: boolean | null;
  banReason?: string | null;
  banExpires?: Date | null;
  phone?: string | null;
  department?: string | null;
  batch?: string | null;
  studentId?: string | null;
  avatarId?: string | null;
  buyerProfile?: boolean | null;
}

export interface SiteConfigDoc {
  _id: string;
  terms?: string[];
  /** "marketplace_contact" (shared/siteContact.ts). */
  contact?: Omit<import("../../shared/siteContact").MarketplaceContact, "updated_at">;
  updated_at: Date;
  updated_by: string;
}

export interface PresenceDoc {
  _id: string;
  last_seen_at: Date;
  online_until: Date;
}

// ---- Row ↔ document mapping ------------------------------------------------------------

type Row = Record<string, unknown>;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:?\d{2})$/;
const isDateKey = (key: string) => key === "at" || key.endsWith("_at");

/**
 * Dates inside JSON columns come back as ISO strings; the documents always held Dates
 * there (e.g. `payment.submitted_at`, `refunds[].at`, `history[].at`). Revives values
 * under keys named `at` or ending in `_at`.
 */
export function reviveDates<T>(value: T, key = ""): T {
  if (typeof value === "string")
    return (isDateKey(key) && ISO_DATE.test(value) ? new Date(value) : value) as T;
  if (Array.isArray(value)) return value.map((v) => reviveDates(v, key)) as T;
  if (value && typeof value === "object" && !(value instanceof Date)) {
    const out: Row = {};
    for (const [k, v] of Object.entries(value)) out[k] = reviveDates(v, k);
    return out as T;
  }
  return value;
}

const isDecimal = (v: unknown): v is Prisma.Decimal => Prisma.Decimal.isDecimal(v);
const plainNumber = (v: unknown) => (isDecimal(v) ? v.toNumber() : v);

interface ModelSpec {
  /** Optional document fields: absent (not null) in the document while NULL in the row. */
  optional?: readonly string[];
  /** JSONB columns (dates inside are revived; null is written as SQL NULL). */
  json?: readonly string[];
  /** Row columns that are not part of the document. */
  omit?: readonly string[];
  /** Keep the row's `id` as `id` (embedded lines such as order items), not `_id`. */
  keepId?: boolean;
}

export interface Mapper<T, Create, Update> {
  /** A row as the document type. */
  doc(row: object): T;
  /** Same, keeping null for a missing row. */
  maybe(row: object | null | undefined): T | null;
  docs(rows: object[]): T[];
  /** A whole document as row data for `create`. */
  data(doc: T): Create;
  /** Some document fields as row data for `update` (undefined fields are left alone). */
  patch(fields: Partial<T>): Update;
}

function mapper<T, Create = unknown, Update = unknown>(
  spec: ModelSpec = {},
): Mapper<T, Create, Update> {
  const optional = new Set(spec.optional ?? []);
  const jsonCols = new Set(spec.json ?? []);
  const omit = new Set(spec.omit ?? []);
  const idKey = spec.keepId ? "id" : "_id";
  const doc = (row: object): T => {
    const out: Row = {};
    for (const [k, v] of Object.entries(row)) {
      if (omit.has(k)) continue;
      if (v === null && optional.has(k)) continue;
      out[k === "id" ? idKey : k] = jsonCols.has(k) ? reviveDates(v, k) : plainNumber(v);
    }
    return out as T;
  };
  const write = (fields: object): Row => {
    const out: Row = {};
    for (const [k, v] of Object.entries(fields)) {
      if (v === undefined) continue;
      out[k === "_id" ? "id" : k] = jsonCols.has(k) ? json(v) : v;
    }
    return out;
  };
  return {
    doc,
    maybe: (row) => (row ? doc(row) : null),
    docs: (rows) => rows.map(doc),
    data: (d) => write(d as object) as Create,
    patch: (f) => write(f as object) as Update,
  };
}

// ---- Products and their variants --------------------------------------------------------

/** Always load a product's variants with it (stock lives there). */
export const PRODUCT_INCLUDE = {
  variants: { orderBy: { position: "asc" } },
} as const satisfies Prisma.ProductInclude;

function variantDoc(row: Row): ProductVariant {
  const v: ProductVariant = {
    id: row["id"] as string,
    options: (row["options"] ?? {}) as Record<string, string>,
    price:
      row["price"] === null || row["price"] === undefined
        ? null
        : Number(plainNumber(row["price"])),
    stock: row["stock"] as number,
    // Always present (null when unset), as the MongoDB backend stored them.
    sku: (row["sku"] ?? null) as string | null,
    volume: (row["volume"] ?? null) as ProductVariant["volume"],
    weight: (row["weight"] ?? null) as ProductVariant["weight"],
  };
  return v;
}

/** Variant rows to create for a product (positions keep the seller's order). */
export function variantRows(variants: readonly ProductVariant[] | undefined) {
  return (variants ?? []).map((v, position) => ({
    id: v.id,
    position,
    options: v.options as Prisma.InputJsonValue,
    price: v.price,
    stock: v.stock,
    sku: v.sku ?? null,
    volume: json(v.volume),
    weight: json(v.weight),
  }));
}

const productBase = mapper<
  ProductDoc,
  Prisma.ProductUncheckedCreateInput,
  Prisma.ProductUncheckedUpdateInput
>({
  // Fields MongoDB stored on every new product (often as null) are not listed, so the API
  // keeps returning them as `null`; only fields that could be missing are.
  optional: [
    "product_type",
    "variant_options",
    "variant_pricing",
    "online_payment",
    "moderation",
    "moderation_reason",
    "moderated_at",
  ],
  json: ["variant_options", "size_chart"],
  omit: ["variants"],
});

export const products = {
  ...productBase,
  doc(row: object): ProductDoc {
    const r = row as Row;
    // A full product row loaded without its variants would look like a product without
    // stock rules; fail loudly instead (load it with PRODUCT_INCLUDE).
    if (!("variants" in r) && "price" in r && "store_id" in r)
      throw new Error("products.doc: load products with PRODUCT_INCLUDE");
    const d = productBase.doc(r);
    if (Array.isArray(r["variants"])) d.variants = (r["variants"] as Row[]).map(variantDoc);
    return d;
  },
  maybe(row: object | null | undefined): ProductDoc | null {
    return row ? products.doc(row) : null;
  },
  docs(rows: object[]): ProductDoc[] {
    return rows.map((r) => products.doc(r));
  },
  /** Row data for create, variants included (nested create). */
  data(doc: ProductDoc): Prisma.ProductUncheckedCreateInput {
    const { variants, ...rest } = doc;
    return { ...productBase.data(rest as ProductDoc), variants: { create: variantRows(variants) } };
  },
  /** Row data for update; when `variants` is given they replace the current ones. */
  patch(fields: Partial<ProductDoc>): Prisma.ProductUncheckedUpdateInput {
    const { variants, ...rest } = fields;
    const out = productBase.patch(rest);
    if (variants !== undefined) out.variants = { deleteMany: {}, create: variantRows(variants) };
    return out;
  },
};

// ---- Orders and their lines --------------------------------------------------------------

export const ORDER_INCLUDE = {
  items: { orderBy: { position: "asc" } },
} as const satisfies Prisma.OrderInclude;

/** Orders whose `payment.status` (JSONB) is `status`. */
export const paymentStatusIs = (status: string): Prisma.OrderWhereInput => ({
  payment: { path: ["status"], equals: status },
});

/**
 * Orders whose `payment.status` is not `status`, including orders with no payment
 * (cash on delivery), like MongoDB's `{"payment.status": {$ne: status}}`. A JSON path
 * filter alone skips rows where the path is missing.
 */
export const paymentStatusNot = (status: string): Prisma.OrderWhereInput => ({
  OR: [{ payment: { equals: Prisma.DbNull } }, { NOT: paymentStatusIs(status) }],
});

const itemMapper = mapper<OrderItemDoc>({
  optional: ["variant_id", "variant_label", "variant_options"],
  json: ["variant_options"],
  omit: ["order_id", "position"],
  keepId: true,
});

/** Order lines to create (positions keep the cart's order). */
export function itemRows(items: readonly OrderItemDoc[]) {
  return items.map((it, position) => ({
    id: it.id,
    position,
    product_id: it.product_id,
    product_name: it.product_name,
    product_image: it.product_image,
    unit_price: it.unit_price,
    quantity: it.quantity,
    line_total: it.line_total,
    variant_id: it.variant_id ?? null,
    variant_label: it.variant_label ?? null,
    variant_options: json(it.variant_options),
  }));
}

const orderBase = mapper<
  OrderDoc,
  Prisma.OrderUncheckedCreateInput,
  Prisma.OrderUncheckedUpdateInput
>({
  optional: [
    "fulfillment",
    "delivery_promise",
    "same_day",
    "delivered_at",
    "refunded_amount",
    "refunds",
    "payment",
    "payment_trx_key",
  ],
  json: ["fulfillment", "delivery_promise", "same_day", "refunds", "payment"],
  omit: ["items"],
});

export const orders = {
  ...orderBase,
  doc(row: object): OrderDoc {
    const r = row as Row;
    if (!("items" in r) && "subtotal" in r && "buyer_id" in r)
      throw new Error("orders.doc: load orders with ORDER_INCLUDE");
    const d = orderBase.doc(r);
    if (Array.isArray(r["items"])) d.items = (r["items"] as Row[]).map((i) => itemMapper.doc(i));
    return d;
  },
  maybe(row: object | null | undefined): OrderDoc | null {
    return row ? orders.doc(row) : null;
  },
  docs(rows: object[]): OrderDoc[] {
    return rows.map((r) => orders.doc(r));
  },
  data(doc: OrderDoc): Prisma.OrderUncheckedCreateInput {
    const { items, ...rest } = doc;
    return { ...orderBase.data(rest as OrderDoc), items: { create: itemRows(items) } };
  },
  patch(fields: Partial<OrderDoc>): Prisma.OrderUncheckedUpdateInput {
    const { items, ...rest } = fields;
    if (items !== undefined) throw new Error("orders.patch: order lines are never rewritten");
    return orderBase.patch(rest);
  },
};

// ---- Every other table -------------------------------------------------------------------

export const users = mapper<
  UserDoc,
  Prisma.UserUncheckedCreateInput,
  Prisma.UserUncheckedUpdateInput
>({
  optional: [
    "image",
    "role",
    "banned",
    "banReason",
    "banExpires",
    "avatarId",
    "buyerProfile",
    "signupAs",
  ],
  omit: ["signupAs"],
});
export const staffRoles = mapper<
  StaffRoleDoc,
  Prisma.StaffRoleUncheckedCreateInput,
  Prisma.StaffRoleUncheckedUpdateInput
>({
  optional: ["active_key"],
  json: ["profile"],
});
export const sessionRoles = mapper<
  SessionRoleDoc,
  Prisma.SessionRoleUncheckedCreateInput,
  Prisma.SessionRoleUncheckedUpdateInput
>();
export const sellers = mapper<
  SellerDoc,
  Prisma.SellerUncheckedCreateInput,
  Prisma.SellerUncheckedUpdateInput
>();
export const sellerIdentities = mapper<
  SellerIdentityDoc,
  Prisma.SellerIdentityUncheckedCreateInput,
  Prisma.SellerIdentityUncheckedUpdateInput
>();
export const stores = mapper<
  StoreDoc,
  Prisma.StoreUncheckedCreateInput,
  Prisma.StoreUncheckedUpdateInput
>({
  // Fields MongoDB stored on every new store (often as null) are not listed, so the API keeps
  // returning them as `null`. setup_prompt_seen_at in particular: the seller UI shows the
  // one-time setup prompt only when it is exactly `null`.
  optional: ["fee_suspension", "payment_methods", "auto_reply", "delivery_time"],
  json: [
    "fee_suspension",
    "payment_methods",
    "auto_reply",
    "contact_links",
    "delivery",
    "delivery_time",
  ],
});
export const reviews = mapper<
  ReviewDoc,
  Prisma.ReviewUncheckedCreateInput,
  Prisma.ReviewUncheckedUpdateInput
>();
export const notifications = mapper<
  NotificationDoc,
  Prisma.NotificationUncheckedCreateInput,
  Prisma.NotificationUncheckedUpdateInput
>();
export const conversations = mapper<
  ConversationDoc,
  Prisma.ConversationUncheckedCreateInput,
  Prisma.ConversationUncheckedUpdateInput
>({
  optional: ["kind", "context_id", "context_subtitle", "auto_replied_at"],
});
export const messages = mapper<
  MessageDoc,
  Prisma.MessageUncheckedCreateInput,
  Prisma.MessageUncheckedUpdateInput
>({
  optional: ["auto_reply", "auto_reply_key"],
});
export const emailOutbox = mapper<
  EmailJobDoc,
  Prisma.EmailJobUncheckedCreateInput,
  Prisma.EmailJobUncheckedUpdateInput
>();
export const preowned = mapper<
  PreOwnedDoc,
  Prisma.PreOwnedListingUncheckedCreateInput,
  Prisma.PreOwnedListingUncheckedUpdateInput
>({
  // subcategory / item_type: MongoDB stored them (often null) on every listing since the
  // category tree; the API keeps returning them as `null` rather than leaving them out.
  optional: ["price_type", "sold_price"],
});
export const bloodRequests = mapper<
  BloodRequestDoc,
  Prisma.BloodRequestUncheckedCreateInput,
  Prisma.BloodRequestUncheckedUpdateInput
>();
export const donors = mapper<
  DonorProfileDoc,
  Prisma.DonorProfileUncheckedCreateInput,
  Prisma.DonorProfileUncheckedUpdateInput
>();
export const basha = mapper<
  BashaDoc,
  Prisma.BashaListingUncheckedCreateInput,
  Prisma.BashaListingUncheckedUpdateInput
>({
  json: ["facilities", "roommate"],
});
export const reports = mapper<
  ReportDoc,
  Prisma.ReportUncheckedCreateInput,
  Prisma.ReportUncheckedUpdateInput
>();
export const complaints = mapper<
  ComplaintDoc,
  Prisma.ComplaintUncheckedCreateInput,
  Prisma.ComplaintUncheckedUpdateInput
>({
  optional: ["reporter_role", "subject_user_id", "open_key"],
  json: ["history"],
});
export const events = mapper<
  EventDoc,
  Prisma.MarketplaceEventUncheckedCreateInput,
  Prisma.MarketplaceEventUncheckedUpdateInput
>();
export const invoices = mapper<
  PlatformInvoiceDoc,
  Prisma.PlatformInvoiceUncheckedCreateInput,
  Prisma.PlatformInvoiceUncheckedUpdateInput
>();
export const paymentSubmissions = mapper<
  PaymentSubmissionDoc,
  Prisma.PaymentSubmissionUncheckedCreateInput,
  Prisma.PaymentSubmissionUncheckedUpdateInput
>({
  optional: ["open_key", "trx_key"],
});
export const promotions = mapper<
  PromotionDoc,
  Prisma.PromotionUncheckedCreateInput,
  Prisma.PromotionUncheckedUpdateInput
>();
export const paymentConfig = mapper<
  PaymentConfigDoc,
  Prisma.PaymentConfigUncheckedCreateInput,
  Prisma.PaymentConfigUncheckedUpdateInput
>();
export const paymentAudit = mapper<
  PaymentAuditDoc,
  Prisma.PaymentAuditUncheckedCreateInput,
  Prisma.PaymentAuditUncheckedUpdateInput
>();
export const adminAudit = mapper<
  AdminAuditDoc,
  Prisma.AdminAuditUncheckedCreateInput,
  Prisma.AdminAuditUncheckedUpdateInput
>();
export const storeFollows = mapper<
  StoreFollowDoc,
  Prisma.StoreFollowUncheckedCreateInput,
  Prisma.StoreFollowUncheckedUpdateInput
>();
export const siteConfig = mapper<
  SiteConfigDoc,
  Prisma.SiteConfigUncheckedCreateInput,
  Prisma.SiteConfigUncheckedUpdateInput
>({
  optional: ["contact"],
  json: ["contact"],
});
export const presence = mapper<
  PresenceDoc,
  Prisma.UserPresenceUncheckedCreateInput,
  Prisma.UserPresenceUncheckedUpdateInput
>();

// ---- Start-up ------------------------------------------------------------------------------

const READY_RETRY_MS = 60_000;
let ready: Promise<void> | undefined;

/** Pending / Processing / Shipped orders become Confirmed (no-op once migrated). */
export async function migrateOrderStatuses(): Promise<number> {
  const r = await db().order.updateMany({
    where: { status: { in: ["pending", "processing", "shipped"] } },
    data: { status: "confirmed" },
  });
  return r.count;
}

/**
 * Once per process: the reference data the foreign keys need (every campus in
 * shared/universities.ts, so adding one there is the only change needed) and the old
 * order-status migration. The tables themselves come from `prisma migrate deploy`.
 */
export function ensureDatabase(): Promise<void> {
  ready ??= (async () => {
    await db().university.createMany({
      data: UNIVERSITIES.map((u) => ({ slug: u.slug, name: u.name, short_name: u.short_name })),
      skipDuplicates: true,
    });
    await migrateOrderStatuses();
  })().catch((err) => {
    // Retry on a later request, but not on every request while the cause persists.
    setTimeout(() => (ready = undefined), READY_RETRY_MS).unref?.();
    throw err;
  });
  return ready;
}

let timeZone: Promise<string> | undefined;

/**
 * The time zone of the app's database sessions, read once per process. Sessions are
 * pinned to UTC (pgSession.ts); anything else would shift every date the app reads.
 * A failed read is retried on a later request.
 */
export function sessionTimeZone(): Promise<string> {
  timeZone ??= db().$queryRaw<{ tz: string }[]>`SELECT current_setting('TimeZone') AS tz`
    .then((rows) => String(rows[0]?.tz ?? ""))
    .catch((err: unknown) => {
      timeZone = undefined;
      throw err;
    });
  return timeZone;
}

/** Test helper: run the start-up work again (a fresh database). */
export function resetDatabaseStateForTests(): void {
  ready = undefined;
  timeZone = undefined;
}

let lastPurge = 0;
const PURGE_EVERY_MS = 10 * 60_000;

/**
 * Rows that only matter until a time has passed (MongoDB removed them with TTL indexes):
 * per-account write counters and the account type of sessions that have expired. Every
 * read checks the expiry itself, so this is only housekeeping; at most every 10 minutes.
 */
export async function purgeExpiredRows(now = new Date(), force = false): Promise<void> {
  if (!force && Date.now() - lastPurge < PURGE_EVERY_MS) return;
  lastPurge = Date.now();
  await Promise.all([
    db().apiRateLimit.deleteMany({ where: { expires_at: { lt: now } } }),
    db().sessionRole.deleteMany({ where: { expires_at: { lt: now } } }),
  ]);
}

// ---- Serialisation ---------------------------------------------------------

type Serialized<T> = T extends Date
  ? string
  : T extends (infer U)[]
    ? Serialized<U>[]
    : T extends object
      ? { [K in keyof T as K extends "_id" ? "id" : K]: Serialized<T[K]> }
      : T;

function serializeValue(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (isDecimal(value)) return value.toNumber();
  if (Array.isArray(value)) return value.map(serializeValue);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k === "_id" ? "id" : k] = serializeValue(v);
    return out;
  }
  return value;
}

/** `_id` → `id`, Date → ISO string. */
export function toApi<T extends object>(doc: T): Serialized<T> {
  return serializeValue(doc) as Serialized<T>;
}
