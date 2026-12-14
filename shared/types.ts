import type { ProductVariant, SizeChart, VariantDimension } from "./variants";
import type { OrderPayment, PaymentMethods } from "./sellerPayments";
import { LISTED_PRODUCT_CATEGORIES } from "./catalog";
/** API data shapes shared by the Express server and the React client. Dates are ISO strings. */

export type StoreStatus = "pending" | "approved" | "rejected" | "suspended";
/**
 * Three order states: an order is Confirmed when placed (its value is the seller's
 * "pending money"), then the seller marks it Delivered (counts as sold / earnings) or
 * it is Cancelled. Delivered and Cancelled are final.
 */
export type OrderStatus = "confirmed" | "delivered" | "cancelled";
export const ORDER_STATUSES: OrderStatus[] = ["confirmed", "delivered", "cancelled"];
/** Statuses older orders may still carry; they all mean "confirmed" now. */
export const LEGACY_OPEN_STATUSES = ["pending", "processing", "shipped"] as const;
export const normalizeOrderStatus = (s: string): OrderStatus =>
  s === "delivered" || s === "cancelled" ? s : "confirmed";

/** Confirmed → Delivered or Cancelled; delivered/cancelled are final. */
export function canMoveOrder(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return true;
  return from === "confirmed";
}

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  department: string | null;
  batch: string | null;
  avatar_path: string | null;
  role: string;
  /** false for a seller-only account that hasn't created its Buyer profile (GET /me). */
  buyer_profile?: boolean;
}

export interface Seller {
  id: string;
  user_id: string;
  university_slug: string;
  full_name: string;
  email: string;
  phone: string;
  department: string;
  batch: string;
  avatar_path: string | null;
  status: StoreStatus;
  order_email_enabled: boolean;
  notification_email: string | null;
  created_at: string;
  updated_at: string;
}

export interface Store {
  id: string;
  seller_id: string;
  user_id: string;
  university_slug: string;
  name: string;
  description: string;
  category: string;
  /** The seller's own category name when `category` is "Others". */
  category_other?: string | null;
  contact_number: string;
  logo_path: string | null;
  status: StoreStatus;
  rejection_reason: string | null;
  approved_at: string | null;
  featured_university_slug: string | null;
  /** Set while the store is unpublished only because a platform fee is overdue. */
  fee_suspension?: FeeSuspension | null;
  /** Owner/admin view only: WhatsApp digits after +880 and bKash/Nagad accounts. */
  whatsapp?: string | null;
  payment_methods?: PaymentMethods | null;
  /** Public contact details and social links the seller chose to show. */
  contact_links?: import("./storeContact").StoreContactLinks | null;
  /** Delivery zones and charges (absent = every default zone, free; pickup on). */
  delivery?: import("./delivery").DeliverySettings | null;
  /** Guaranteed delivery days, delay notice and same-day delivery. */
  delivery_time?: import("./deliveryTime").DeliveryTimeSettings | null;
  /** When the one-time "Set Up Your Store" prompt was answered (null = not yet). */
  setup_prompt_seen_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface FeeSuspension {
  previous_status: StoreStatus;
  invoice_ids: string[];
  suspended_at: string;
}

export interface SellerProduct {
  id: string;
  store_id: string;
  user_id: string;
  university_slug: string;
  name: string;
  /** A category slug (shared/catalog.ts); "others" when the seller named their own. */
  category: string;
  /** The seller's own category name when `category` is "others". */
  category_other?: string | null;
  /** Subcategory / item type slugs (shared/categoryTree.ts) — Home & Living listings. */
  subcategory?: string | null;
  item_type?: string | null;
  price: number;
  /** Optional "was" price (always greater than `price`) — marks the listing as an offer. */
  original_price?: number | null;
  condition: string;
  description: string;
  images: string[];
  in_stock: boolean;
  is_active: boolean;
  featured_university_slug: string | null;
  product_type?: string;
  variant_options?: VariantDimension[];
  variants?: ProductVariant[];
  size_chart?: SizeChart | null;
  variant_pricing?: "same" | "per_variant";
  online_payment?: boolean;
  /** Set by CampusCart admins: "hidden" = out of the marketplace until an admin restores it. */
  moderation?: Moderation;
  /** Why it was hidden (the seller's own view only). */
  moderation_reason?: string | null;
  moderated_at?: string | null;
  created_at: string;
  updated_at: string;
}

/** A marketplace listing: the seller's product without the owner's account id or moderation notes. */
export interface PublicProduct extends Omit<
  SellerProduct,
  "user_id" | "moderation" | "moderation_reason" | "moderated_at"
> {
  store_name: string;
  seller_id: string;
  /** the store's WhatsApp digits after +880, when the seller set one */
  store_whatsapp?: string | null;
  rating: number;
  review_count: number;
}

/** One page of a marketplace's public catalogue (GET /api/catalog). */
export interface CatalogPage {
  items: PublicProduct[];
  /** Listings matching the filters, across all pages. */
  total: number;
  page: number;
  limit: number;
  has_more: boolean;
}

/** Live listings in one category (GET /api/catalog/categories). */
export interface CategoryCount {
  category: string;
  count: number;
}

/** Product names for the search bar's suggestions (GET /api/catalog/suggest). */
export interface CatalogSuggestions {
  /** Listing names, best match first. */
  products: string[];
  /** The search text they match (trimmed, lowercase). */
  q?: string;
}

export interface PublicStore {
  id: string;
  name: string;
  category: string;
  /** The seller's own category name when `category` is "Others". */
  category_other: string | null;
  description: string;
  university_slug: string;
  logo_path: string | null;
  featured_university_slug: string | null;
  approved_at: string | null;
  created_at: string;
  /** Public contact details and social links (only what the seller filled in). */
  contact_links?: import("./storeContact").StoreContactLinks | null;
  /** WhatsApp: the 10 digits after +880, when the seller added one. */
  whatsapp?: string | null;
  /** Guaranteed delivery days, a delay notice and same-day delivery, when set. */
  delivery_time?: import("./deliveryTime").DeliveryTimeSettings | null;
}

/** Approved store in the public directory, with listing and rating aggregates. */
export interface PublicStoreSummary extends PublicStore {
  product_count: number;
  rating: number;
  review_count: number;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string | null;
  product_name: string;
  product_image: string | null;
  unit_price: number;
  quantity: number;
  line_total: number;
  variant_id?: string | null;
  variant_label?: string | null;
  variant_options?: Record<string, string> | null;
  created_at: string;
}

export interface Order {
  id: string;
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
  shipping_fee: number;
  total: number;
  status: OrderStatus;
  created_at: string;
  updated_at: string;
  delivered_at?: string | null;
  /**
   * Part of the subtotal CampusCart recorded as refunded to the buyer (0 = none). Only
   * admins record refunds; the history with their notes stays in the admin console.
   */
  refunded_amount: number;
  /** absent on older orders = cash on delivery */
  payment?: OrderPayment | null;
  /** Delivery or pickup (absent on older orders = delivery to the address). */
  fulfillment?: {
    method: "delivery" | "pickup";
    zone_key: string | null;
    zone_name: string | null;
    hall: string | null;
    /** The delivery charge when it was placed (kept even if the store changes it later). */
    charge?: number;
    free?: boolean;
    rule?: import("./delivery").ChargeRule;
  } | null;
  /** The delivery promise when it was placed (absent on older orders). */
  delivery_promise?: import("./deliveryTime").OrderDeliveryPromise | null;
  /** Same-day delivery agreed by buyer and seller after placing it. */
  same_day?: import("./deliveryTime").SameDayArrangement | null;
  order_items: OrderItem[];
}

export interface Review {
  id: string;
  order_id: string;
  product_id: string;
  buyer_id: string;
  rating: number;
  comment: string;
  created_at: string;
}

export interface PublicReview {
  id: string;
  author: string;
  rating: number;
  comment: string;
  created_at: string;
}

export interface SellerReview extends PublicReview {
  product_id: string;
  product_name: string;
}

export interface EarningsTransaction {
  order_id: string;
  delivered_at: string;
  customer_name: string;
  items: Array<{ product_name: string; quantity: number; line_total: number }>;
  /** Product subtotal minus any refund recorded on the order. */
  amount: number;
  /** Refunded to the buyer (already taken off `amount`). */
  refunded: number;
}

/** Seller earnings — computed only from this seller's DELIVERED orders. */
export interface SellerEarnings {
  total_earnings: number;
  this_month: number;
  delivered_orders: number;
  /** Pending money: value of Confirmed orders not yet delivered; not counted as earnings. */
  awaiting_delivery: number;
  transactions: EarningsTransaction[];
}

export interface AppNotification {
  id: string;
  user_id: string;
  audience: "buyer" | "seller";
  kind: string;
  title: string;
  body: string;
  order_id: string | null;
  read_at: string | null;
  created_at: string;
}

export interface ChatConversation {
  id: string;
  product_id: string;
  store_id: string;
  seller_user_id: string;
  buyer_id: string;
  university_slug: string;
  product_name: string;
  product_price: number;
  product_image: string | null;
  buyer_name: string;
  first_message_at: string | null;
  last_message_at: string | null;
  last_message_preview: string;
  created_at: string;
  /** What the conversation is about. Missing on older rows = a Marketplace product. */
  kind?: ChatKind;
  /** Id of the listing/request/profile for non-product conversations. */
  context_id?: string | null;
  /** Short second line for the context card, e.g. "B+ · Dhaka Medical College". */
  context_subtitle?: string | null;
  /** Name of the owner (seller side), shown to the person who started the chat. */
  owner_name?: string | null;
  /** Whether the other participant is active right now (participants only). */
  other_presence?: ChatPresence | undefined;
}

export interface ChatPresence {
  /** True only while their signed-in tab is open and visible (recent heartbeat). */
  online: boolean;
  last_seen_at: string | null;
}

/** "store": a buyer's general chat with a store ("Message Seller" on the store page). */
export type ChatKind = "product" | "store" | "preowned" | "blood_request" | "donor" | "basha";

export interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  sender_role: "buyer" | "seller";
  body: string;
  read_at: string | null;
  created_at: string;
  /** the store's automatic first reply */
  auto_reply?: boolean;
}

export interface AdminApplication {
  store: Store;
  seller: Seller | null;
  studentId: string | null;
  /** The photo itself is signed on demand: GET /api/admin/applications/:storeId/student-id-photo. */
  hasStudentIdImage: boolean;
  logoUrl: string | null;
  universityName: string | null;
}

export interface StoreOrderSummary {
  total: number;
  confirmed: number;
  delivered: number;
  cancelled: number;
  deliveredSales: number;
}

export interface AdminOrder {
  order: Omit<Order, "order_items">;
  items: OrderItem[];
}

/** One admin action on a record (admin_audit_log), newest first. */
export interface AdminAuditEntry {
  id: string;
  actor_id: string;
  actor_name: string;
  action: string;
  note: string | null;
  created_at: string;
}

// ---- Admin: user management ---------------------------------------------------------

export type UserRole = "user" | "admin" | "moderator";
export const BAN_DURATIONS_DAYS = [1, 3, 7, 30] as const;

/** A user account in the admin list. Never the student ID or the password. */
export interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  email_verified: boolean;
  role: UserRole;
  /** Banned right now (a temporary ban that has run out counts as not banned). */
  banned: boolean;
  ban_reason: string | null;
  /** null while banned = until an admin lifts it */
  ban_expires: string | null;
  created_at: string | null;
  store: { id: string; name: string; status: StoreStatus } | null;
  /** Listed in ADMIN_EMAILS: promoted again automatically, so the role can't be removed here. */
  admin_by_config: boolean;
}

export interface AdminUserList {
  users: AdminUserRow[];
  total: number;
  page: number;
  page_size: number;
}

// ---- Admin: product moderation ------------------------------------------------------

/** A marketplace product in the admin moderation list. */
export interface AdminProductRow {
  id: string;
  name: string;
  price: number;
  category: string;
  category_other: string | null;
  image: string | null;
  store_id: string;
  store_name: string;
  store_status: StoreStatus;
  university_slug: string;
  /** the seller's own switch */
  is_active: boolean;
  in_stock: boolean;
  moderation: Moderation;
  moderation_reason: string | null;
  moderated_at: string | null;
  created_at: string;
}

export interface AdminProductList {
  products: AdminProductRow[];
  total: number;
  page: number;
  page_size: number;
}

export interface AdminUserDetail extends AdminUserRow {
  phone: string;
  department: string;
  batch: string;
  /** Orders this account placed as a buyer. */
  orders: { confirmed: number; delivered: number; cancelled: number };
  active_sessions: number;
  audit: AdminAuditEntry[];
}

export type UploadKind =
  | "product"
  | "store-logo"
  | "avatar"
  | "student-id"
  | "preowned"
  | "basha"
  | "event"
  /** a buyer's bKash/Nagad payment screenshot (private: seller and admins only) */
  | "payment-proof";

/** Homepage event (admin-managed). Products are references to existing listings. */
export interface MarketplaceEvent {
  id: string;
  university_slug: string;
  title: string;
  description: string;
  banner_url: string;
  product_ids: string[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/** Public view of the active event: only its currently available products, in admin order. */
export interface PublicEvent {
  id: string;
  university_slug: string;
  title: string;
  description: string;
  banner_url: string;
  products: PublicProduct[];
}

export interface UploadSignature {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  type: "upload" | "authenticated";
  /** Signed: must be sent unchanged as `allowed_formats`. */
  allowedFormats: string;
}

// ---- Campus modules: Pre-Owned, Blood Donation, BashaLagbe ----------------

/** Admin moderation flag, separate from the owner's own status. */
export type Moderation = "visible" | "hidden";

/** Public name of the person behind a listing. Never e-mail, phone or student ID. */
export interface PublicOwner {
  id: string;
  name: string;
  member_since: string | null;
}

export const PREOWNED_CONDITIONS = ["like-new", "good", "fair", "used"] as const;
export type PreOwnedCondition = (typeof PREOWNED_CONDITIONS)[number];
export const PREOWNED_CONDITION_LABELS: Record<PreOwnedCondition, string> = {
  "like-new": "Like New",
  good: "Good",
  fair: "Fair",
  used: "Used",
};
export type PreOwnedStatus = "available" | "sold";

export interface PreOwnedListing {
  id: string;
  owner_id: string;
  university_slug: string;
  title: string;
  description: string;
  category: string;
  /** The owner's own category name when `category` is "Other". */
  category_other?: string | null;
  /** Subcategory / item type slugs (shared/categoryTree.ts), for Home & Living. */
  subcategory: string | null;
  item_type: string | null;
  price: number;
  price_type: PreOwnedPriceType;
  /** The agreed sale price, shown to the owner only (null for everyone else). */
  sold_price: number | null;
  original_price: number | null;
  condition: PreOwnedCondition;
  images: string[];
  location: string;
  status: PreOwnedStatus;
  moderation: Moderation;
  owner: PublicOwner;
  is_owner: boolean;
  created_at: string;
  updated_at: string;
}

export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
export type BloodGroup = (typeof BLOOD_GROUPS)[number];
export type BloodRequestStatus = "active" | "fulfilled" | "cancelled";
/** "messages" keeps contact inside CampusCart; "phone" shows a number the user chose to share. */
export type ContactPreference = "messages" | "phone";

export interface BloodRequest {
  id: string;
  owner_id: string;
  university_slug: string;
  patient_name: string | null;
  blood_group: BloodGroup;
  hospital_name: string;
  hospital_location: string;
  needed_on: string;
  donors_needed: number;
  contact_preference: ContactPreference;
  /** Only present when the requester chose to share a phone number. */
  contact_phone: string | null;
  description: string;
  status: BloodRequestStatus;
  moderation: Moderation;
  owner: PublicOwner;
  is_owner: boolean;
  created_at: string;
  updated_at: string;
}

export type DonorAvailability = "available" | "unavailable";

export interface DonorProfile {
  id: string;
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
  is_owner: boolean;
  created_at: string;
  updated_at: string;
}

export const BASHA_TYPES = ["single_room", "shared_room", "apartment"] as const;
export type BashaType = (typeof BASHA_TYPES)[number];
export const BASHA_TYPE_LABELS: Record<BashaType, string> = {
  single_room: "Single Room",
  shared_room: "Roommate Needed / Shared Room",
  apartment: "Full Apartment",
};
export type BashaStatus = "available" | "rented" | "unavailable";
export const BASHA_FACILITY_KEYS = [
  "attached_bathroom",
  "balcony",
  "kitchen",
  "furnished",
  "electricity",
  "water",
  "wifi",
  "gas",
] as const;
export type BashaFacilityKey = (typeof BASHA_FACILITY_KEYS)[number];

export interface BashaFacilities {
  attached_bathroom: boolean;
  /** Only when attached_bathroom is true. */
  bathroom_type: "private" | "shared" | null;
  balcony: boolean;
  kitchen: boolean;
  /** Only when kitchen is true. */
  kitchen_type: "private" | "shared" | null;
  furnished: boolean;
  electricity: boolean;
  water: boolean;
  wifi: boolean;
  gas: boolean;
  other: string;
  rules: string;
}

/** Only for single and shared rooms. */
export interface BashaRoommate {
  available_seats: number;
  current_roommates: number;
  preferred_type: string;
  gender_preference: string;
  department_preference: string;
  requirements: string;
}

export interface BashaListing {
  id: string;
  owner_id: string;
  university_slug: string;
  title: string;
  type: BashaType;
  rent: number;
  advance: number | null;
  available_from: string;
  area: string;
  /** Hidden from others unless address_public is true. */
  address: string | null;
  address_public: boolean;
  map_url: string | null;
  images: string[];
  description: string;
  facilities: BashaFacilities;
  roommate: BashaRoommate | null;
  status: BashaStatus;
  moderation: Moderation;
  owner: PublicOwner;
  is_owner: boolean;
  created_at: string;
  updated_at: string;
}

export const REPORT_TARGETS = ["preowned", "blood_request", "donor", "basha"] as const;
export type ReportTarget = (typeof REPORT_TARGETS)[number];
export const REPORT_REASONS = [
  "spam",
  "misleading",
  "inappropriate",
  "scam",
  "already_sold_or_unavailable",
  "other",
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
/** Shortest explanation accepted with the "other" (Something else) report reason. */
export const OTHER_REASON_MIN = 5;
export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  spam: "Spam",
  misleading: "Misleading or false information",
  inappropriate: "Inappropriate content",
  scam: "Possible scam",
  already_sold_or_unavailable: "No longer available",
  other: "Something else",
};
export type ReportStatus = "open" | "reviewed" | "dismissed";

export interface AdminReport {
  id: string;
  target_type: ReportTarget;
  target_id: string;
  target_title: string | null;
  target_moderation: Moderation | null;
  reporter_id: string;
  reporter_name: string;
  reason: ReportReason;
  details: string;
  status: ReportStatus;
  created_at: string;
}

/** Results for the global search, labelled by source. */
export interface ScopedSearchResult {
  scope: "marketplace" | "preowned" | "all";
  marketplace: PublicProduct[];
  preowned: PreOwnedListing[];
  /**
   * Scope "all": Marketplace and Pre-Owned results mixed into one list, a page at a
   * time (relevance interleaves the two; price and newest sort them together).
   */
  items?: SearchMixItem[];
  page?: number;
  total?: number;
  has_more?: boolean;
}

export type SearchMixItem =
  { kind: "product"; product: PublicProduct } | { kind: "preowned"; listing: PreOwnedListing };

/**
 * Pre-Owned categories: the Marketplace's main categories (same names, same order), and
 * "Other" for an owner's own name. Derived, so a new main category appears in both.
 */
export const PREOWNED_PRICE_TYPES = ["fixed", "negotiable"] as const;
export type PreOwnedPriceType = (typeof PREOWNED_PRICE_TYPES)[number];
export const PREOWNED_PRICE_TYPE_LABELS: Record<PreOwnedPriceType, string> = {
  fixed: "Fixed Price",
  negotiable: "Negotiable",
};

export const PREOWNED_CATEGORIES: [string, ...string[]] = [
  ...(LISTED_PRODUCT_CATEGORIES as [string, ...string[]]),
  "Other",
];

/** The Pre-Owned category whose name the owner writes themselves (`category_other`). */
export const OTHER_PREOWNED_CATEGORY = "Other";

/** A listing's category as people read it: the owner's own name for "Other". */
export const preownedCategoryLabel = (l: { category: string; category_other?: string | null }) =>
  (l.category === OTHER_PREOWNED_CATEGORY && l.category_other) || l.category;

/** One Pre-Owned / blood / donor / BashaLagbe record in the admin moderation lists. */
export interface AdminModuleRow {
  id: string;
  title: string;
  subtitle: string;
  status: string;
  moderation: Moderation;
  owner_id: string;
  owner_name: string;
  university_slug: string;
  open_reports: number;
  created_at: string;
}

// ---- Seller payments: platform fee, featured promotions, admin verification ----------

/**
 * Platform fee: 5% of delivered sales (Dhaka time). December 2026 (launch) and
 * January 2027 are free; February 2027 is the first calculated month, invoiced on
 * 1 March 2027 and payable 1–10 March.
 */
export const PLATFORM_FEE_PERCENT = 5;
export const BILLING_START_MONTH = "2027-02";
export const BILLING_TIMEZONE = "Asia/Dhaka";
/** Months that never carry a platform fee, whatever BILLING_START_MONTH says. */
export const FREE_MONTHS: readonly string[] = ["2026-12", "2027-01"];
/** True for a "YYYY-MM" month with no platform fee: before billing starts, or a free month. */
export const isFeeFreeMonth = (key: string) =>
  key < BILLING_START_MONTH || FREE_MONTHS.includes(key);
/** Seller-facing billing messages (Bengali, as worded by CampusCart). */
export const FEE_MESSAGES = {
  january_free: "জানুয়ারি মাসে Platform Fee সম্পূর্ণ ফ্রি।",
  february_calculating:
    "ফেব্রুয়ারি মাসের বিক্রির ওপর Platform Fee হিসাব করা হচ্ছে। ইনভয়েস মার্চ মাসে তৈরি হবে।",
  no_sales: "এই মাসে কোনো বিক্রি হয়নি, তাই কোনো Platform Fee নেই।",
} as const;

export type PromotionPackageId = "starter" | "growth" | "premium" | "business";
export interface PromotionPackage {
  id: PromotionPackageId;
  name: string;
  days: number;
  price: number;
  max_products: number;
}
export const PROMOTION_PACKAGES: PromotionPackage[] = [
  { id: "starter", name: "Starter Boost", days: 3, price: 39, max_products: 3 },
  { id: "growth", name: "Growth Boost", days: 7, price: 79, max_products: 7 },
  { id: "premium", name: "Premium Boost", days: 15, price: 149, max_products: 15 },
  { id: "business", name: "Business Boost", days: 30, price: 249, max_products: 30 },
];

export type PaymentMethod = "bkash" | "nagad";
export type PaymentType = "platform_fee" | "promotion";
/** Stored invoice state; "overdue" is reported separately (unpaid after the deadline). */
export type InvoiceStatus = "pending" | "submitted" | "rejected" | "paid" | "not_due" | "waived";
/** What the dashboards show: the stored state, with overdue/not-due resolved. */
export type PaymentDisplayStatus =
  "not_due" | "pending" | "submitted" | "paid" | "overdue" | "rejected" | "waived";
export type SubmissionStatus = "pending_verification" | "confirmed" | "rejected";
export type PromotionStatus =
  | "awaiting_payment"
  | "payment_submitted"
  | "payment_rejected"
  | "active"
  | "expired"
  | "cancelled";

export interface PlatformInvoice {
  id: string;
  store_id: string;
  billing_month: string; // YYYY-MM (Dhaka)
  period_start: string; // ISO, inclusive
  period_end: string; // ISO, exclusive
  eligible_sales: number;
  order_count: number;
  commission_percent: number;
  fee: number;
  due_at: string; // ISO: end of the 10th of the next month, Dhaka
  status: InvoiceStatus;
  display_status: PaymentDisplayStatus;
  overdue: boolean;
  paid_amount: number | null;
  paid_at: string | null;
  payment_submission_id: string | null;
  created_at: string;
}

export interface SellerPromotion {
  id: string;
  package_id: PromotionPackageId;
  package_name: string;
  price: number;
  duration_days: number;
  duration_hours: number;
  product_ids: string[];
  products: { id: string; name: string }[];
  status: PromotionStatus;
  /** "scheduled" = approved, starts when the store's current promotion ends. */
  live_state: "not_started" | "scheduled" | "live" | "ended";
  starts_at: string | null;
  expires_at: string | null;
  created_at: string;
}

/** A seller's own view of a payment they submitted (no admin notes or ids). */
export interface SellerPaymentSubmission {
  id: string;
  type: PaymentType;
  label: string;
  invoice_id: string | null;
  promotion_id: string | null;
  method: PaymentMethod;
  sender_phone: string;
  receiver_number: string;
  trx_id: string;
  expected_amount: number;
  submitted_amount: number;
  status: SubmissionStatus;
  rejection_reason: string | null;
  submitted_at: string;
  verified_at: string | null;
}

export interface PaymentMethodOption {
  method: PaymentMethod;
  number: string;
}

export interface SellerPaymentsOverview {
  store_status: StoreStatus;
  fee_suspended: boolean;
  billing_starts: string; // YYYY-MM
  current_month: {
    month: string;
    period_start: string | null; // null while before billing starts
    sales: number;
    estimated_fee: number;
    billable: boolean;
  };
  invoices: PlatformInvoice[];
  methods: PaymentMethodOption[];
  packages: PromotionPackage[];
  promotions: SellerPromotion[];
  submissions: SellerPaymentSubmission[];
}

export interface AdminPaymentSubmission extends SellerPaymentSubmission {
  store_id: string;
  store_name: string;
  seller_id: string;
  seller_name: string;
  seller_email: string;
  billing_month: string | null;
  package_id: PromotionPackageId | null;
  package_name: string | null;
  products: { id: string; name: string }[];
  amount_difference: number;
  verified_amount: number | null;
  verified_by: string | null;
  admin_note: string | null;
}

export interface AdminPromotion extends SellerPromotion {
  store_id: string;
  store_name: string;
  approved_by: string | null;
  approved_at: string | null;
}

export interface AdminStorePaymentRow {
  store_id: string;
  store_name: string;
  seller_name: string;
  seller_email: string;
  university_slug: string;
  store_created_at: string;
  store_status: StoreStatus;
  fee_suspended: boolean;
  current_month_sales: number;
  previous_month: string;
  previous_month_sales: number;
  previous_month_fee: number;
  payment_status: PaymentDisplayStatus;
  last_payment_at: string | null;
  has_pending_submission: boolean;
  active_promotion: { package_name: string; expires_at: string } | null;
}

export interface AdminPaymentsOverview {
  now: string;
  current_month: string;
  previous_month: string;
  stores: AdminStorePaymentRow[];
  pending_count: number;
  revenue: AdminRevenue;
}

/** Platform revenue: two streams, each split into collected and pending money. */
export interface AdminRevenue {
  platform_fee: {
    /** bills paid and confirmed by an admin */
    collected: number;
    collected_count: number;
    /** submitted payments not yet verified */
    pending: number;
    pending_count: number;
    /** bills still owed (no payment, or a rejected one) */
    unpaid: number;
    unpaid_count: number;
  };
  promotions: {
    collected: number;
    collected_count: number;
    pending: number;
    pending_count: number;
  };
}

/** The approved promotion a seller manages featured products with (null = none). */
export interface SellerFeaturing {
  promotion: {
    id: string;
    package_name: string;
    max_products: number;
    product_ids: string[];
    starts_at: string;
    expires_at: string;
    /** false while approved but scheduled after the current one */
    live: boolean;
  } | null;
}

export interface MonthlySales {
  month: string;
  period_start: string | null;
  period_end: string;
  billable: boolean;
  eligible_sales: number;
  order_count: number;
  fee: number;
  invoice: PlatformInvoice | null;
}

/**
 * A month's platform fee as sellers and admins see it:
 * - upcoming: the sales month is still running (or hasn't started), so the fee can't be paid yet;
 * - due: payable now (from the 1st of the next month until the end of the 10th);
 * - pending_verification: a payment was submitted and waits for an admin (not paid yet);
 * - paid: an admin verified the payment;
 * - overdue: unpaid after the deadline;
 * - no_fee: nothing to pay (no eligible sales, the free launch month, or before the store existed);
 * - waived: an admin waived the fee.
 */
export type MonthlyFeeStatus =
  "upcoming" | "due" | "pending_verification" | "paid" | "overdue" | "no_fee" | "waived";

export interface SellerFeeMonth {
  month: string; // YYYY-MM sales month (Dhaka)
  billable: boolean;
  eligible_sales: number;
  order_count: number;
  commission_percent: number;
  /** the fee (an estimate while the month is still running) */
  fee: number;
  status: MonthlyFeeStatus;
  /** true only when the seller can submit a payment right now */
  payable: boolean;
  /** first instant payment is accepted: 00:00 on the 1st of the next month, Dhaka */
  payable_from: string;
  /** exclusive end of the deadline: 00:00 on the 11th of the next month, Dhaka */
  due_at: string;
  /** what to tell the seller (why they can't pay, why there's no fee, …) */
  message: string | null;
  invoice: PlatformInvoice | null;
  /** the latest payment submitted for this month's bill */
  submission: SellerPaymentSubmission | null;
}

/** Unpaid platform fees the seller must pay now, oldest first (for the dashboard popup). */
export interface SellerOutstandingFees {
  fees: SellerFeeMonth[];
  total: number;
}

export interface AdminMonthlyFeeRow {
  store_id: string;
  store_name: string;
  seller_id: string;
  seller_name: string;
  store_status: StoreStatus;
  fee_suspended: boolean;
  eligible_sales: number;
  order_count: number;
  fee: number;
  status: MonthlyFeeStatus;
  invoice_id: string | null;
  paid_at: string | null;
  paid_amount: number | null;
  /** the payment shown: the verified one when paid, else the latest submitted */
  submission: AdminPaymentSubmission | null;
}

export interface AdminMonthlyFees {
  month: string;
  /** false while the sales month is still running (fees are estimates, nothing payable) */
  closed: boolean;
  payable_from: string;
  due_at: string;
  rows: AdminMonthlyFeeRow[];
  summary: {
    sellers_with_sales: number;
    fees_generated: number;
    fees_collected: number;
    paid_count: number;
    fees_unpaid: number;
    unpaid_count: number;
    fees_pending: number;
    pending_count: number;
    overdue_count: number;
    no_fee_count: number;
  };
}

export interface PaymentAuditEntry {
  id: string;
  actor_id: string;
  actor_name: string;
  store_id: string | null;
  target_type: "invoice" | "submission" | "promotion" | "store" | "config";
  target_id: string | null;
  action: string;
  previous_status: string | null;
  new_status: string | null;
  note: string | null;
  created_at: string;
}

export interface AdminStorePayments {
  store: {
    id: string;
    name: string;
    status: StoreStatus;
    fee_suspended: boolean;
    created_at: string;
    university_slug: string;
  };
  seller: { id: string; name: string; email: string; phone: string };
  months: MonthlySales[];
  invoices: PlatformInvoice[];
  submissions: AdminPaymentSubmission[];
  promotions: AdminPromotion[];
  audit: PaymentAuditEntry[];
}

export interface PaymentConfig {
  bkash_number: string;
  nagad_number: string;
  bkash_enabled: boolean;
  nagad_enabled: boolean;
  updated_by: string | null;
  updated_at: string | null;
}

// ---- Store follows --------------------------------------------------------------------

export interface StoreFollowStatus {
  store_id: string;
  follower_count: number;
  /** null when not signed in */
  following: boolean | null;
  /** false for the store's own seller (and stores that aren't published) */
  can_follow: boolean;
}

export interface FollowedStore extends PublicStore {
  followed_at: string;
  follower_count: number;
  /** "approved" = open; other stores the buyer still follows show as unavailable. */
  status: StoreStatus;
  /** Listings buyers can see now (active, not hidden). */
  active_product_count: number;
  /**
   * Units this buyer bought from the store, from their real orders: confirmed and
   * delivered count; cancelled orders and rejected payments never do.
   */
  purchased_count: number;
}

// ---- Marketplace complaints ------------------------------------------------------------
// A signed-in user reports a product, a store, or one of their own orders. Only the
// reporter and admins can read a complaint; the seller is never told who complained.
// (Campus posts keep using the separate REPORT_* flow above.)

export const COMPLAINT_TARGETS = ["product", "store", "order", "buyer", "feedback"] as const;
export type ComplaintTarget = (typeof COMPLAINT_TARGETS)[number];

export const COMPLAINT_CATEGORIES = {
  product: ["counterfeit", "prohibited", "misleading", "wrong_price", "offensive", "other"],
  store: ["scam", "impersonation", "unresponsive", "harassment", "prohibited", "other"],
  order: [
    "not_delivered",
    "wrong_item",
    "not_as_described",
    "payment",
    "refund",
    "seller_conduct",
    "other",
  ],
  /** A seller reports the buyer of one of their orders. */
  buyer: ["fake_order", "no_show", "payment_fraud", "harassment", "other"],
  /** Complaints, recommendations and feedback about CampusCart itself (no target). */
  feedback: ["complaint", "feature_request", "suggestion", "general"],
} as const satisfies Record<ComplaintTarget, readonly string[]>;
export type ComplaintCategory = (typeof COMPLAINT_CATEGORIES)[ComplaintTarget][number];

export const COMPLAINT_CATEGORY_LABELS: Record<ComplaintCategory, string> = {
  counterfeit: "Fake or counterfeit item",
  prohibited: "Prohibited or illegal items",
  misleading: "Misleading description or photos",
  wrong_price: "Wrong or misleading price",
  offensive: "Offensive content",
  scam: "Scam or fraud",
  impersonation: "Pretending to be someone else",
  unresponsive: "Seller doesn't respond",
  harassment: "Harassment or abusive messages",
  not_delivered: "Order not delivered",
  wrong_item: "Wrong or damaged item",
  not_as_described: "Item not as described",
  payment: "Payment problem",
  refund: "Refund not received",
  seller_conduct: "Seller's behaviour",
  other: "Something else",
  fake_order: "Fake or prank order",
  no_show: "Didn't receive or pick up the order",
  payment_fraud: "Fake payment or TrxID",
  complaint: "Complaint",
  feature_request: "Feature request",
  suggestion: "Recommendation",
  general: "General feedback",
};

/** The admin console's four report categories. */
export const COMPLAINT_GROUPS = {
  buyer_report: ["product", "store"],
  seller_report: ["buyer"],
  order_report: ["order"],
  feedback: ["feedback"],
} as const satisfies Record<string, readonly ComplaintTarget[]>;
export type ComplaintGroup = keyof typeof COMPLAINT_GROUPS;
export const COMPLAINT_GROUP_LABELS: Record<ComplaintGroup, string> = {
  buyer_report: "Buyer's Report",
  seller_report: "Seller's Report",
  order_report: "Order Report",
  feedback: "Recommendation / Complaint",
};

export const COMPLAINT_STATUSES = ["open", "in_review", "resolved", "dismissed"] as const;
export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];

/** Steps in a complaint's history. "note" entries are internal to admins. */
export type ComplaintAction =
  "created" | "in_review" | "reopened" | "resolved" | "dismissed" | "note";

/** A complaint as its reporter sees it ("My complaints"). */
export interface MyComplaint {
  id: string;
  target_type: ComplaintTarget;
  target_id: string;
  /** Product name, store name or order number when the complaint was filed. */
  target_label: string;
  category: ComplaintCategory;
  description: string;
  status: ComplaintStatus;
  /** CampusCart's answer once the complaint is resolved or dismissed. */
  resolution_note: string | null;
  /** Status changes, oldest first. Internal admin notes are never included. */
  timeline: Array<{ status: ComplaintStatus; at: string }>;
  created_at: string;
  updated_at: string;
}

export interface AdminComplaintRow {
  id: string;
  target_type: ComplaintTarget;
  target_id: string;
  target_label: string;
  store_id: string | null;
  store_name: string | null;
  category: ComplaintCategory;
  status: ComplaintStatus;
  reporter_name: string;
  /** Who filed it, in this complaint: the buyer or the seller of the order, or a user. */
  reporter_role: "buyer" | "seller" | "user";
  created_at: string;
  updated_at: string;
}

export interface AdminComplaintHistoryEntry {
  action: ComplaintAction;
  actor_name: string;
  note: string | null;
  at: string;
}

export interface AdminComplaintDetail extends AdminComplaintRow {
  description: string;
  resolution_note: string | null;
  reporter_id: string;
  /** Admins only, to contact the reporter; null once the account is deleted. */
  reporter_email: string | null;
  /** Where the reported product, store or order stands now, in words. */
  target_state: string;
  /** Other complaints about the same product, store or order that are still open. */
  other_open_on_target: number;
  /** Every complaint this reporter has filed (including this one). */
  reporter_total: number;
  /** Seller's report: the reported buyer (admins only). */
  subject_user_id: string | null;
  subject_name: string | null;
  history: AdminComplaintHistoryEntry[];
}

export interface AdminComplaintList {
  complaints: AdminComplaintRow[];
  total: number;
  page: number;
  page_size: number;
  /** How many complaints are in each status (for the tabs). */
  counts: Record<ComplaintStatus, number>;
  /** Open + in-review complaints per report category. */
  group_counts: Record<ComplaintGroup, number>;
}

// ---- Order refunds (recorded by admins) -------------------------------------------------
// CampusCart never holds the money: the seller pays the buyer back. An admin records the
// refund once it is confirmed, so the order's sales, the seller's earnings and the next
// platform-fee bill are based on what the seller actually kept.

/** "refund": money given back; "correction": takes back part of an earlier entry. */
export type RefundEntryKind = "refund" | "correction";

export interface AdminOrderRefundEntry {
  id: string;
  kind: RefundEntryKind;
  /** Always positive; a correction lowers the refunded total by this much. */
  amount: number;
  note: string;
  actor_name: string;
  at: string;
}

/** How refunds on an order relate to its store's platform-fee bill. */
export interface RefundBillingInfo {
  /** "YYYY-MM" (Asia/Dhaka) the order counts in for fees: its delivery month. */
  billing_month: string;
  /** That month is before charging starts, so refunds change no fee. */
  fee_free: boolean;
  /** The bill already issued for that month. Recording a refund never changes it. */
  invoice: { fee: number; eligible_sales: number; status: InvoiceStatus } | null;
}

export interface AdminOrderRefunds {
  order_id: string;
  store_name: string | null;
  customer_name: string;
  status: OrderStatus;
  subtotal: number;
  refunded_amount: number;
  /** subtotal − refunded_amount: the most a new refund can be. */
  refundable: number;
  delivered_at: string | null;
  /** Oldest first. */
  refunds: AdminOrderRefundEntry[];
  /** Null unless the order is delivered (only delivered orders count for fees). */
  billing: RefundBillingInfo | null;
}
