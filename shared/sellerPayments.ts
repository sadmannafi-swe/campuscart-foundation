/**
 * Seller-configured contact and payment details: an optional WhatsApp number (+880 is
 * fixed; the seller enters the remaining 10 digits) and optional bKash / Nagad accounts
 * buyers pay into directly. CampusCart never takes or confirms these payments itself:
 * the buyer submits a TrxID and the seller verifies it against their own account.
 */

export const WALLETS = ["bkash", "nagad"] as const;
export type Wallet = (typeof WALLETS)[number];

export const ACCOUNT_TYPES = ["personal", "agent", "merchant"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export interface WalletAccount {
  account_type: AccountType;
  /** 11-digit Bangladeshi mobile number, e.g. 01883240000 */
  number: string;
}

export type PaymentMethods = Partial<Record<Wallet, WalletAccount>>;

export const WALLET_LABEL: Record<Wallet, string> = { bkash: "bKash", nagad: "Nagad" };
export const ACCOUNT_TYPE_LABEL: Record<AccountType, string> = {
  personal: "Personal",
  agent: "Agent",
  merchant: "Merchant",
};
/** The wallet-app action a buyer uses for each kind of receiving account. */
export const ACCOUNT_TYPE_ACTION: Record<AccountType, string> = {
  personal: "Send Money",
  agent: "Cash Out",
  merchant: "Payment",
};

export const WHATSAPP_DIGITS = /^\d{10}$/;
export const WALLET_NUMBER = /^01[3-9]\d{8}$/;
/** bKash / Nagad transaction ids: letters and digits. */
export const TRX_ID = /^[A-Z0-9]{8,12}$/;

export const normalizeTrxId = (s: string) => s.replace(/\s+/g, "").toUpperCase();

/** Default seller auto-reply. `{buyer_name}` is replaced with the buyer's name. */
export const DEFAULT_AUTO_REPLY =
  "Hello {buyer_name},\nThank you for contacting us! Our seller will respond to your message as soon as possible. Kindly allow us a little time to review your inquiry.\nWe appreciate your patience. Thank you!";
export const AUTO_REPLY_MAX = 1000;

export interface AutoReplySettings {
  enabled: boolean;
  message: string;
}

/** The buyer's WhatsApp message about a product (name included when known). */
export function productWhatsAppMessage(
  productName: string,
  productUrl: string,
  buyerName?: string | null,
): string {
  const who = buyerName?.trim() ? `Hello! I'm ${buyerName.trim()}.` : "Hello!";
  return `${who} I'm interested in your product: ${productName}. Could you please provide more details?\nProduct Link: ${productUrl}`;
}

/** "+880 1883240000" */
export const formatWhatsApp = (digits: string) => `+880 ${digits}`;

/** A wa.me link that opens a chat with the seller, prefilled with the message. */
export function whatsAppLink(digits: string, message: string): string {
  return `https://wa.me/880${digits}?text=${encodeURIComponent(message)}`;
}

/** Step-by-step instruction shown to the buyer for one seller account. */
export function paymentInstruction(wallet: Wallet, acc: WalletAccount, amount: string): string {
  return `Open ${WALLET_LABEL[wallet]}, choose "${ACCOUNT_TYPE_ACTION[acc.account_type]}", send ${amount} to ${acc.number} (${ACCOUNT_TYPE_LABEL[acc.account_type]}), then enter the TrxID from the confirmation.`;
}

/** What checkout may show for a store, given the products the buyer is ordering from it. */
export interface StorePaymentOptions {
  store_id: string;
  store_name: string;
  /** wallets the store accepts for THIS order (empty = cash on delivery only) */
  methods: PaymentMethods;
  /** Where the store delivers and whether pickup is offered (charges set by the seller). */
  delivery?: {
    zones: import("./delivery").DeliveryZoneOption[];
    pickup: boolean;
  };
  /** Guaranteed delivery days, delay notice and same-day delivery, when the store set them. */
  delivery_time?: import("./deliveryTime").DeliveryTimeSettings | null;
}

export type PaymentStatus = "cod" | "pending_verification" | "verified" | "rejected";

/** Stored with an order that the buyer chose to pay online. */
export interface OrderPayment {
  method: "cod" | Wallet;
  account_type?: AccountType | null;
  account_number?: string | null;
  /** What the buyer sends (payable + any cash-out charge), whole taka. */
  amount?: number | null;
  /** The order's payable amount before the cash-out charge. */
  base_amount?: number | null;
  /** Personal-account Send Money cash-out charge added (0 / absent = none). */
  cashout_charge?: number | null;
  trx_id?: string | null;
  /** The buyer's own bKash/Nagad number the payment was sent from. */
  payer_number?: string | null;
  status: PaymentStatus;
  submitted_at?: string | null;
  verified_at?: string | null;
  /** Set when the seller rejected the payment, with the reason the buyer is shown. */
  rejected_at?: string | null;
  rejection_reason?: string | null;
  /** A payment screenshot was uploaded (the image itself is private). */
  has_proof?: boolean;
}

// ---- Personal-account "Send Money" cash-out charge ---------------------------------
// A seller who receives into a PERSONAL bKash/Nagad account pays the wallet's cash-out
// fee to turn it into cash, so the buyer adds it: bKash 1.85% and Nagad 1.5% (৳18.50
// and ৳15 per ৳1,000). Calculated on the order's payable amount and rounded UP to a whole
// taka. Agent (Cash Out) and merchant (Payment) accounts have no charge added.

/** Basis points (1/100 of a percent): bKash 1.85%, Nagad 1.5%. */
export const CASHOUT_RATE_BP: Record<Wallet, number> = { bkash: 185, nagad: 150 };

export interface CashoutQuote {
  /** The order's payable amount (items + delivery). */
  base: number;
  /** Added for the seller's cash-out; 0 when none applies. */
  charge: number;
  /** What the buyer sends: whole taka, never less than `base`. */
  total: number;
  /** The charge applies (personal account, Send Money). */
  applies: boolean;
}

/**
 * The one calculation used by checkout and the API (which recomputes it and never trusts
 * the client). Integer arithmetic in paisa, so 1000 × 1.85% is exactly 18.5 → ৳1,019.
 */
export function cashoutQuote(
  wallet: Wallet,
  accountType: AccountType,
  payable: number,
): CashoutQuote {
  const paisa = Math.max(0, Math.round(payable * 100));
  const base = paisa / 100;
  if (accountType !== "personal") return { base, charge: 0, total: base, applies: false };
  // ceil(paisa × (10000 + bp) / 10000 / 100) without floating-point error
  const scaled = paisa * (10_000 + CASHOUT_RATE_BP[wallet]);
  const total = Math.ceil(scaled / 1_000_000);
  return { base, charge: Math.round((total - base) * 100) / 100, total, applies: true };
}
