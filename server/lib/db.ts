import type { ProductVariant, SizeChart, VariantDimension } from "../../shared/variants";
import type { AutoReplySettings, OrderPayment, PaymentMethods } from "../../shared/sellerPayments";
import type { PaymentHistoryAction } from "../../shared/paymentVerification";
import { attachDatabasePool } from "@vercel/functions/db-connections";
import {
  MongoClient,
  type Collection,
  type Db,
  type Document,
  type IndexDescription,
} from "mongodb";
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
import { COMPLAINT_CATEGORIES, COMPLAINT_STATUSES, COMPLAINT_TARGETS } from "../../shared/types";
import { errorMessage } from "./log";
import type { DeliverySettings, FulfillmentMethod } from "../../shared/delivery";
import type {
  DeliveryTimeSettings,
  OrderDeliveryPromise,
  SameDayArrangement,
} from "../../shared/deliveryTime";
import type { StoreContactLinks } from "../../shared/storeContact";
import type { AccountRole, StaffProfile, StaffRole } from "../../shared/roles";

/**
 * One MongoClient per process. On Vercel the module is reused across warm
 * invocations, so connections are pooled instead of re-opened per request.
 */
let client: MongoClient | undefined;
let db: Db | undefined;
let indexesReady: Promise<void> | undefined;

export function getMongoUri(): string {
  const uri = process.env["MONGODB_URI"];
  if (!uri) throw new Error("MONGODB_URI is not set");
  return uri;
}

/**
 * Pool sizing for serverless: one instance serves many concurrent requests, and a
 * query to Atlas in the same region takes a few milliseconds, so a small pool is
 * plenty. Keeping it small (and closing idle sockets) keeps the total across all
 * warm instances well under the cluster's connection limit (M0: 500).
 */
export const POOL_OPTIONS = {
  maxPoolSize: 5,
  minPoolSize: 0,
  maxIdleTimeMS: 10_000,
  waitQueueTimeoutMS: 10_000,
  serverSelectionTimeoutMS: 8000,
  appName: "campuscart",
} as const;

export function getClient(): MongoClient {
  if (!client) {
    client = new MongoClient(getMongoUri(), POOL_OPTIONS);
    // On Vercel (Fluid compute) keep the instance alive just long enough to close
    // idle connections before it is suspended, so they don't pile up on Atlas.
    // Outside Vercel this is a no-op.
    attachDatabasePool(client);
  }
  return client;
}

export const PRODUCTION_DB_NAME = "campuscart";

export class PreviewDatabaseError extends Error {
  constructor() {
    super("Preview deployments must set MONGODB_DB to a non-production database.");
    this.name = "PreviewDatabaseError";
  }
}

/**
 * The database this deployment may use. Preview deployments fail closed: they
 * must name their own database and may never fall back to (or name) the
 * production one, so a preview built from any branch cannot touch live data.
 */
export function databaseName(env: NodeJS.ProcessEnv = process.env): string {
  const name = (env["MONGODB_DB"] ?? "").trim();
  if (env["VERCEL_ENV"] === "preview") {
    if (!name || name.toLowerCase() === PRODUCTION_DB_NAME) throw new PreviewDatabaseError();
  }
  return name || PRODUCTION_DB_NAME;
}

/** True when this deployment's database settings are unusable (see databaseName). */
export function databaseMisconfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  try {
    databaseName(env);
    return false;
  } catch {
    return true;
  }
}

export function getDb(): Db {
  if (!db) db = getClient().db(databaseName());
  return db;
}

/** Test helper: point the module at another client/database. */
export function setDbForTests(c: MongoClient, name: string) {
  client = c;
  db = c.db(name);
  indexesReady = undefined;
}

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

export const col = {
  staffRoles: () => getDb().collection<StaffRoleDoc>("staff_roles"),
  sessionRoles: () => getDb().collection<SessionRoleDoc>("session_roles"),
  sellers: () => getDb().collection<SellerDoc>("sellers"),
  sellerIdentities: () => getDb().collection<SellerIdentityDoc>("seller_identities"),
  stores: () => getDb().collection<StoreDoc>("stores"),
  products: () => getDb().collection<ProductDoc>("products"),
  orders: () => getDb().collection<OrderDoc>("orders"),
  reviews: () => getDb().collection<ReviewDoc>("reviews"),
  notifications: () => getDb().collection<NotificationDoc>("notifications"),
  conversations: () => getDb().collection<ConversationDoc>("conversations"),
  messages: () => getDb().collection<MessageDoc>("messages"),
  emailOutbox: () => getDb().collection<EmailJobDoc>("email_outbox"),
  users: () => getDb().collection<Document>("user"),
  preowned: () => getDb().collection<PreOwnedDoc>("preowned_listings"),
  bloodRequests: () => getDb().collection<BloodRequestDoc>("blood_requests"),
  donors: () => getDb().collection<DonorProfileDoc>("donor_profiles"),
  basha: () => getDb().collection<BashaDoc>("bashalagbe_listings"),
  reports: () => getDb().collection<ReportDoc>("reports"),
  complaints: () => getDb().collection<ComplaintDoc>("complaints"),
  events: () => getDb().collection<EventDoc>("marketplace_events"),
  invoices: () => getDb().collection<PlatformInvoiceDoc>("platform_invoices"),
  paymentSubmissions: () => getDb().collection<PaymentSubmissionDoc>("payment_submissions"),
  promotions: () => getDb().collection<PromotionDoc>("featured_promotions"),
  paymentConfig: () => getDb().collection<PaymentConfigDoc>("payment_config"),
  paymentAudit: () => getDb().collection<PaymentAuditDoc>("payment_audit_log"),
  adminAudit: () => getDb().collection<AdminAuditDoc>("admin_audit_log"),
  apiRateLimits: () =>
    getDb().collection<{ _id: string; count: number; expires_at: Date }>("api_rate_limits"),
  storeFollows: () => getDb().collection<StoreFollowDoc>("store_follows"),
  billingRuns: () => getDb().collection<{ _id: string; created_at: Date }>("billing_runs"),
  /** Site-wide settings admins edit (e.g. `_id: "popular_searches"`). */
  siteConfig: () =>
    getDb().collection<{
      _id: string;
      terms?: string[];
      /** "marketplace_contact" (shared/siteContact.ts). */
      contact?: Omit<import("../../shared/siteContact").MarketplaceContact, "updated_at">;
      updated_at: Date;
      updated_by: string;
    }>("site_config"),
  /** Chat presence: one row per user, refreshed by their signed-in polling. */
  presence: () =>
    getDb().collection<{ _id: string; last_seen_at: Date; online_until: Date }>("user_presence"),
};

// ---- Schema validation for the module collections ------------------------------
// The API validates every write with zod first; these MongoDB validators are a
// second line so a bad write from anywhere else can't corrupt the data.

const str = { bsonType: "string" };
const date = { bsonType: "date" };
const num = { bsonType: ["double", "int", "long", "decimal"] };
const moderation = { enum: ["visible", "hidden"] };
const base = ["_id", "owner_id", "university_slug", "moderation", "created_at", "updated_at"];

const validators: Record<string, Document> = {
  preowned_listings: {
    $jsonSchema: {
      bsonType: "object",
      required: [...base, "title", "price", "condition", "images", "status", "location"],
      properties: {
        owner_id: str,
        university_slug: str,
        title: { bsonType: "string", minLength: 3, maxLength: 120 },
        price: { ...num, minimum: 0 },
        condition: { enum: ["like-new", "good", "fair", "used"] },
        images: { bsonType: "array", maxItems: 8, items: str },
        status: { enum: ["available", "sold"] },
        moderation,
        created_at: date,
        updated_at: date,
      },
    },
  },
  blood_requests: {
    $jsonSchema: {
      bsonType: "object",
      required: [...base, "blood_group", "hospital_name", "needed_on", "donors_needed", "status"],
      properties: {
        owner_id: str,
        blood_group: { enum: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] },
        needed_on: date,
        donors_needed: { ...num, minimum: 1 },
        contact_preference: { enum: ["messages", "phone"] },
        status: { enum: ["active", "fulfilled", "cancelled"] },
        moderation,
        created_at: date,
        updated_at: date,
      },
    },
  },
  donor_profiles: {
    $jsonSchema: {
      bsonType: "object",
      required: [...base, "name", "blood_group", "availability"],
      properties: {
        owner_id: str,
        blood_group: { enum: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] },
        contact_preference: { enum: ["messages", "phone"] },
        availability: { enum: ["available", "unavailable"] },
        moderation,
        created_at: date,
        updated_at: date,
      },
    },
  },
  bashalagbe_listings: {
    $jsonSchema: {
      bsonType: "object",
      required: [...base, "title", "type", "rent", "available_from", "area", "status", "images"],
      properties: {
        owner_id: str,
        type: { enum: ["single_room", "shared_room", "apartment"] },
        rent: { ...num, minimum: 0 },
        available_from: date,
        images: { bsonType: "array", maxItems: 10, items: str },
        status: { enum: ["available", "rented", "unavailable"] },
        moderation,
        created_at: date,
        updated_at: date,
      },
    },
  },
  reports: {
    $jsonSchema: {
      bsonType: "object",
      required: [
        "_id",
        "target_type",
        "target_id",
        "reporter_id",
        "reason",
        "status",
        "created_at",
      ],
      properties: {
        target_type: { enum: ["preowned", "blood_request", "donor", "basha"] },
        status: { enum: ["open", "reviewed", "dismissed"] },
        created_at: date,
      },
    },
  },
  complaints: {
    $jsonSchema: {
      bsonType: "object",
      required: [
        "_id",
        "university_slug",
        "target_type",
        "target_id",
        "target_label",
        "reporter_id",
        "category",
        "description",
        "status",
        "history",
        "created_at",
        "updated_at",
      ],
      properties: {
        target_type: { enum: [...COMPLAINT_TARGETS] },
        category: { enum: [...new Set(Object.values(COMPLAINT_CATEGORIES).flat())] },
        description: { bsonType: "string", maxLength: 1000 },
        status: { enum: [...COMPLAINT_STATUSES] },
        history: { bsonType: "array", maxItems: 200 },
        created_at: date,
        updated_at: date,
      },
    },
  },
};

/** Same validator already on the collection? (Skips a collMod round-trip.) */
const sameValidator = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Applies the module validators. They are a second line of defence only (zod
 * already validates every write), so this is best-effort: a database user that
 * may not run `collMod` — Atlas's built-in `readWrite` role, for example — must
 * never take the API down. Failures are logged and the API carries on.
 */
async function ensureValidators() {
  const database = getDb();
  const existing = new Map(
    (await database.listCollections({}, { nameOnly: false }).toArray()).map((c) => [
      c.name,
      (c as { options?: { validator?: unknown } }).options?.validator,
    ]),
  );
  await Promise.all(
    Object.entries(validators).map(async ([name, validator]) => {
      try {
        if (existing.has(name)) {
          if (sameValidator(existing.get(name), validator)) return;
          await database.command({ collMod: name, validator, validationLevel: "moderate" });
        } else {
          await database.createCollection(name, { validator, validationLevel: "moderate" });
        }
      } catch (err) {
        // 48 = NamespaceExists: another instance created it first.
        if ((err as { code?: number }).code === 48) return;
        console.warn(
          `[db] schema validator for "${name}" not applied (${errorMessage(err, 300)}); continuing without it`,
        );
      }
    }),
  );
}

const INDEX_RETRY_MS = 60_000;

type IndexSpec = {
  collection: string;
  key: IndexDescription["key"];
  unique?: boolean;
  /** Unique only among documents that have this field (used as a lock). */
  partialOn?: string;
  /** TTL index: documents are deleted this many seconds after the indexed date. */
  expireAfterSeconds?: number;
};
const ix = (collection: string, key: Record<string, 1 | -1>, unique?: boolean): IndexSpec => ({
  collection,
  key,
  ...(unique ? { unique } : {}),
});
const lockIx = (collection: string, field: string): IndexSpec => ({
  collection,
  key: { [field]: 1 },
  unique: true,
  partialOn: field,
});

/** Every index the app relies on (core marketplace first, then the campus modules). */
export const INDEX_SPECS: IndexSpec[] = [
  ix("sellers", { user_id: 1 }, true),
  ix("stores", { seller_id: 1 }, true),
  ix("stores", { status: 1, university_slug: 1 }),
  ix("products", { store_id: 1, created_at: -1 }),
  ix("products", { is_active: 1, created_at: -1 }),
  ix("orders", { buyer_id: 1, created_at: -1 }),
  lockIx("orders", "payment_trx_key"),
  ix("orders", { seller_user_id: 1, created_at: -1 }),
  ix("orders", { "payment.status": 1, created_at: -1 }),
  ix("reviews", { order_id: 1, product_id: 1 }, true),
  ix("reviews", { product_id: 1, created_at: -1 }),
  ix("notifications", { user_id: 1, audience: 1, created_at: -1 }),
  ix("conversations", { buyer_id: 1, product_id: 1 }, true),
  ix("conversations", { seller_user_id: 1, last_message_at: -1 }),
  ix("messages", { conversation_id: 1, created_at: 1 }),
  lockIx("messages", "auto_reply_key"),
  ix("email_outbox", { kind: 1, order_id: 1 }, true),
  ix("email_outbox", { status: 1, created_at: 1 }),
  ix("preowned_listings", { university_slug: 1, moderation: 1, status: 1, created_at: -1 }),
  ix("preowned_listings", { owner_id: 1, created_at: -1 }),
  ix("blood_requests", { university_slug: 1, moderation: 1, status: 1, created_at: -1 }),
  ix("blood_requests", { owner_id: 1, created_at: -1 }),
  ix("donor_profiles", { owner_id: 1 }, true),
  ix("donor_profiles", { university_slug: 1, moderation: 1, availability: 1, blood_group: 1 }),
  ix("bashalagbe_listings", { university_slug: 1, moderation: 1, status: 1, created_at: -1 }),
  ix("bashalagbe_listings", { owner_id: 1, created_at: -1 }),
  ix("reports", { reporter_id: 1, target_type: 1, target_id: 1 }, true),
  ix("reports", { status: 1, created_at: -1 }),
  ix("marketplace_events", { university_slug: 1, is_active: 1, updated_at: -1 }),
  ix("orders", { store_id: 1, status: 1, delivered_at: 1 }),
  ix("platform_invoices", { store_id: 1, billing_month: 1 }, true),
  ix("platform_invoices", { status: 1, due_at: 1 }),
  ix("platform_invoices", { billing_month: 1, status: 1 }),
  ix("payment_submissions", { status: 1, submitted_at: -1 }),
  ix("payment_submissions", { store_id: 1, submitted_at: -1 }),
  lockIx("payment_submissions", "open_key"),
  lockIx("payment_submissions", "trx_key"),
  ix("featured_promotions", { store_id: 1, created_at: -1 }),
  ix("featured_promotions", { university_slug: 1, status: 1, expires_at: 1 }),
  ix("featured_promotions", { status: 1, expires_at: 1 }),
  ix("payment_audit_log", { store_id: 1, created_at: -1 }),
  ix("payment_audit_log", { created_at: -1 }),
  ix("admin_audit_log", { created_at: -1 }),
  // Per-account write counters expire on their own once the window has passed.
  { collection: "api_rate_limits", key: { expires_at: 1 }, expireAfterSeconds: 0 },
  ix("admin_audit_log", { target_type: 1, target_id: 1, created_at: -1 }),
  ix("store_follows", { user_id: 1, store_id: 1 }, true),
  ix("store_follows", { store_id: 1 }),
  ix("store_follows", { user_id: 1, created_at: -1 }),
  // Marketplace complaints: one active complaint per reporter and target, the reporter's
  // list (also the daily cap), the admin queue by status, and open complaints per target.
  lockIx("complaints", "open_key"),
  ix("complaints", { reporter_id: 1, created_at: -1 }),
  ix("complaints", { status: 1, created_at: -1 }),
  ix("complaints", { target_type: 1, target_id: 1, status: 1 }),
  // Better Auth's MongoDB adapter creates its own field indexes at runtime (user.email,
  // session.token, session.userId, account.userId, verification.identifier, rateLimit.key).
  // It has none for the Google sign-in lookup by provider + provider account id, which
  // otherwise scans the whole `account` collection. Not unique on purpose: it only speeds
  // up the lookup and can never fail on existing data or change sign-in behaviour.
  ix("account", { providerId: 1, accountId: 1 }),
  // Administrative roles: at most one active Admin/Moderator role per account (the lock
  // field is set only while active), the role lists, and an account's role history.
  lockIx("staff_roles", "active_key"),
  ix("staff_roles", { status: 1, role: 1, assigned_at: -1 }),
  ix("staff_roles", { user_id: 1, assigned_at: -1 }),
  // The account type a signed-in session is using expires with the session.
  { collection: "session_roles", key: { expires_at: 1 }, expireAfterSeconds: 0 },
];

const keyOf = (key: unknown) => JSON.stringify(key);

/**
 * The indexes from INDEX_SPECS that don't exist yet. Reads only: one listIndexes
 * per collection, all in parallel. A missing collection simply has none yet.
 */
export async function missingIndexes(): Promise<IndexSpec[]> {
  const database = getDb();
  const names = [...new Set(INDEX_SPECS.map((s) => s.collection))];
  const existing = new Map<string, Set<string>>();
  await Promise.all(
    names.map(async (name) => {
      try {
        const list = await database.collection(name).listIndexes().toArray();
        existing.set(name, new Set(list.map((i) => keyOf(i["key"]))));
      } catch (err) {
        // 26 = NamespaceNotFound: the collection doesn't exist yet.
        if ((err as { code?: number }).code !== 26) throw err;
        existing.set(name, new Set());
      }
    }),
  );
  return INDEX_SPECS.filter((s) => !existing.get(s.collection)?.has(keyOf(s.key)));
}

/** Module collections whose schema validator is missing or out of date. */
async function validatorsNeeded(): Promise<boolean> {
  const list = await getDb().listCollections({}, { nameOnly: false }).toArray();
  const current = new Map(
    list.map((c) => [c.name, (c as { options?: { validator?: unknown } }).options?.validator]),
  );
  return Object.entries(validators).some(
    ([name, v]) => !current.has(name) || !sameValidator(current.get(name), v),
  );
}

/**
 * Makes sure the indexes exist, once per process. On a database that is already
 * set up this costs two parallel rounds of reads (listCollections + listIndexes)
 * and writes nothing; it only creates what is missing (a new database, or an
 * index added in a later release). createIndex is idempotent on the server, so
 * two instances racing here is harmless.
 */
/** Pending / Processing / Shipped orders become Confirmed (no-op once migrated). */
export async function migrateOrderStatuses(): Promise<number> {
  const r = await getDb()
    .collection("orders")
    .updateMany(
      { status: { $in: ["pending", "processing", "shipped"] } },
      { $set: { status: "confirmed" } },
    );
  return r.modifiedCount;
}

export function ensureIndexes(): Promise<void> {
  indexesReady ??= (async () => {
    const [missing, needValidators] = await Promise.all([missingIndexes(), validatorsNeeded()]);
    // Validators go first so a new module collection is created with its validator
    // (createIndex would otherwise create it without one).
    if (needValidators) await ensureValidators();
    // One-time, idempotent: the order lifecycle is now Confirmed → Delivered / Cancelled.
    await migrateOrderStatuses();
    await Promise.all(
      missing.map((s) =>
        getDb()
          .collection(s.collection)
          .createIndex(s.key, {
            ...(s.unique ? { unique: true } : {}),
            ...(s.partialOn
              ? { partialFilterExpression: { [s.partialOn]: { $exists: true } } }
              : {}),
            ...(s.expireAfterSeconds !== undefined
              ? { expireAfterSeconds: s.expireAfterSeconds }
              : {}),
          }),
      ),
    );
  })().catch((err) => {
    // Retry on a later request, but not on every request while the cause persists.
    setTimeout(() => (indexesReady = undefined), INDEX_RETRY_MS).unref?.();
    throw err;
  });
  return indexesReady;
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

export type { Collection };
