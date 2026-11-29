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
}

export type PaymentStatus = "cod" | "pending_verification" | "verified" | "rejected";

/** Stored with an order that the buyer chose to pay online. */
export interface OrderPayment {
  method: "cod" | Wallet;
  account_type?: AccountType | null;
  account_number?: string | null;
  amount?: number | null;
  trx_id?: string | null;
  /** The buyer's own bKash/Nagad number the payment was sent from. */
  payer_number?: string | null;
  status: PaymentStatus;
  submitted_at?: string | null;
  verified_at?: string | null;
}
