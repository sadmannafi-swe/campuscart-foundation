/**
 * Manual verification of buyers' bKash / Nagad payments for orders. The buyer pays the
 * seller's own wallet and submits the TrxID (and optionally a screenshot); the seller
 * checks their wallet and marks the payment Verified or Rejected (with a reason).
 * CampusCart never moves the money: "Verified" means the seller confirmed receiving it,
 * not that a bank or wallet settled anything.
 */
import type { AccountType, Wallet } from "./sellerPayments";

export const VERIFICATION_STATUSES = ["pending_verification", "verified", "rejected"] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const VERIFICATION_LABEL: Record<VerificationStatus, string> = {
  pending_verification: "Pending Verification",
  verified: "Verified",
  rejected: "Rejected",
};

export const REJECTION_REASON_MIN = 5;
export const REJECTION_REASON_MAX = 300;
export const ADMIN_REVIEW_NOTE_MAX = 300;

/** Common reasons a seller can pick (they can also type their own). */
export const REJECTION_REASON_PRESETS = [
  "No payment with this TrxID reached my account",
  "The amount received is less than the order total",
  "The sender number doesn't match the payment",
  "The screenshot doesn't match the transaction",
] as const;

/** Checks a rejection reason; null when fine. Used by the form and the API. */
export function rejectionReasonProblem(reason: unknown): string | null {
  const r = typeof reason === "string" ? reason.trim() : "";
  if (r.length < REJECTION_REASON_MIN)
    return `Tell the buyer why (at least ${REJECTION_REASON_MIN} characters).`;
  if (r.length > REJECTION_REASON_MAX)
    return `Keep the reason under ${REJECTION_REASON_MAX} characters.`;
  return null;
}

export type PaymentHistoryAction = "submitted" | "verified" | "rejected" | "admin_review";

export interface PaymentHistoryEntry {
  action: PaymentHistoryAction;
  actor: "buyer" | "seller" | "admin";
  /** Shown name of who did it (null when the account no longer exists). */
  actor_name: string | null;
  note: string | null;
  at: string;
}

/** One online-payment order as the verification pages list it. */
export interface PaymentVerificationItem {
  order_id: string;
  /** "#1A2B3C4D", as on the order pages */
  order_ref: string;
  order_date: string;
  order_status: "confirmed" | "delivered" | "cancelled";
  store_id: string;
  store_name: string;
  buyer_name: string;
  buyer_phone: string;
  method: Wallet;
  /** What the buyer had to send (order total + any cash-out charge), set by the server. */
  amount: number;
  /** Order total before the cash-out charge. */
  base_amount: number;
  cashout_charge: number;
  trx_id: string;
  /** The buyer's wallet number the money was sent from. */
  payer_number: string | null;
  /** The seller's account the buyer was told to pay. */
  receiver_number: string | null;
  account_type: AccountType | null;
  has_proof: boolean;
  status: VerificationStatus;
  submitted_at: string | null;
  verified_at: string | null;
  rejected_at: string | null;
  rejection_reason: string | null;
  items: { name: string; quantity: number; line_total: number }[];
}

export interface PaymentVerificationDetail extends PaymentVerificationItem {
  /** Short-lived signed link to the private screenshot (null = none uploaded). */
  proof_url: string | null;
  delivery_address: string;
  history: PaymentHistoryEntry[];
}

export interface PaymentVerificationList {
  counts: Record<VerificationStatus, number>;
  items: PaymentVerificationItem[];
}

/** Admin oversight adds who owns the store and who acted. */
export interface AdminPaymentVerificationItem extends PaymentVerificationItem {
  seller_name: string;
  decided_by_name: string | null;
}

export interface AdminPaymentVerificationDetail extends PaymentVerificationDetail {
  seller_name: string;
  decided_by_name: string | null;
}

export interface AdminPaymentVerificationList {
  counts: Record<VerificationStatus, number>;
  items: AdminPaymentVerificationItem[];
}
