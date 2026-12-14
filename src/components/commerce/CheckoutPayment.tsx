import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Banknote, Check, Copy, ImagePlus, Loader2, Smartphone } from "lucide-react";
import { toast } from "sonner";
import {
  ACCOUNT_TYPE_ACTION,
  ACCOUNT_TYPE_LABEL,
  WALLETS,
  WALLET_LABEL,
  WALLET_NUMBER,
  paymentInstruction,
  type CashoutQuote,
  type StorePaymentOptions,
  type Wallet,
} from "@shared/sellerPayments";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiPost } from "@/lib/api";
import type { CartItem } from "@/lib/cart";
import { formatPrice } from "@/lib/format";
import { uploadImage } from "@/lib/uploads";
import { cn } from "@/lib/utils";

export type CheckoutMethod = "cod" | Wallet;

/**
 * Brand colours for the selected wallet. The text stays in the theme's foreground colour
 * (Nagad orange is too light for text); colour marks the border, ring and badge.
 */
const BRAND: Record<Wallet, { selected: string; badge: string }> = {
  bkash: {
    selected: "border-[#E2136E] bg-[#E2136E]/10 ring-2 ring-[#E2136E]",
    badge: "bg-[#E2136E] text-white",
  },
  nagad: {
    selected: "border-[#F6921E] bg-[#F6921E]/10 ring-2 ring-[#F6921E]",
    badge: "bg-gradient-to-br from-[#F6921E] to-[#EC1C24] text-white",
  },
};

/**
 * Wallets offered for these items: only those EVERY store in the order accepts for every
 * product ordered from it (the server re-checks). Cash on delivery is always offered.
 */
export function useCheckoutPaymentOptions(items: CartItem[], enabled: boolean) {
  const ids = [...new Set(items.map((i) => i.productId))].sort();
  const storeIds = [...new Set(items.map((i) => i.storeId))];
  const q = useQuery({
    queryKey: ["payment-options", ids],
    enabled: enabled && ids.length > 0,
    queryFn: () => apiPost<StorePaymentOptions[]>("/orders/payment-options", { product_ids: ids }),
    staleTime: 30_000,
  });
  const options = q.data ?? [];
  const wallets = WALLETS.filter(
    (w) =>
      storeIds.length > 0 &&
      storeIds.every((sid) => options.find((o) => o.store_id === sid)?.methods[w]),
  );
  return { options, wallets, isLoading: q.isLoading };
}

export function CheckoutPayment({
  quotes,
  items,
  options,
  wallets,
  method,
  onMethod,
  trxIds,
  onTrxId,
  payerNumber,
  onPayerNumber,
  proofIds,
  onProof,
}: {
  /** Per store: what to pay with the chosen wallet (null = not this wallet / COD). */
  quotes: Record<string, CashoutQuote | null>;
  items: CartItem[];
  options: StorePaymentOptions[];
  wallets: Wallet[];
  method: CheckoutMethod;
  onMethod: (m: CheckoutMethod) => void;
  trxIds: Record<string, string>;
  onTrxId: (storeId: string, trx: string) => void;
  payerNumber: string;
  onPayerNumber: (n: string) => void;
  /** Optional payment screenshot per store (private upload id). */
  proofIds: Record<string, string>;
  onProof: (storeId: string, id: string | null) => void;
}) {
  const choices: { id: CheckoutMethod; label: string; hint: string }[] = [
    { id: "cod", label: "Cash on Delivery", hint: "Pay the seller on delivery or pickup." },
    ...wallets.map((w) => ({
      id: w,
      label: WALLET_LABEL[w],
      hint: "Pay the seller now and enter the TrxID.",
    })),
  ];
  const storeIds = [...new Set(items.map((i) => i.storeId))];

  return (
    <section className="card-surface space-y-3 p-4" aria-labelledby="pay-h">
      <h2 id="pay-h" className="text-base font-semibold">
        Payment method
      </h2>
      <div role="radiogroup" aria-label="Payment method" className="grid gap-2 sm:grid-cols-3">
        {choices.map((c) => {
          const on = method === c.id;
          return (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={on}
              data-testid={`pay-${c.id}`}
              onClick={() => onMethod(c.id)}
              className={cn(
                "relative flex items-start gap-2 rounded-xl border border-border p-3 text-left transition-colors hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                on &&
                  (c.id === "cod"
                    ? "border-primary bg-primary-soft/50 ring-2 ring-primary"
                    : BRAND[c.id].selected),
              )}
            >
              {c.id === "cod" ? (
                <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary/10">
                  <Banknote className="size-4 text-primary" aria-hidden="true" />
                </span>
              ) : (
                <span
                  className={cn(
                    "grid size-7 shrink-0 place-items-center rounded-lg",
                    BRAND[c.id].badge,
                  )}
                >
                  <Smartphone className="size-4" aria-hidden="true" />
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{c.label}</span>
                <span className="block text-[11px] text-muted-foreground">{c.hint}</span>
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  "grid size-4 shrink-0 place-items-center rounded-full border",
                  on ? "border-foreground bg-foreground text-background" : "border-border",
                )}
              >
                {on && <Check className="size-3" />}
              </span>
            </button>
          );
        })}
      </div>
      {wallets.length === 0 && (
        <p className="text-[11px] text-muted-foreground">
          Online payment isn't available for these items, so cash on delivery is used.
        </p>
      )}

      {method !== "cod" &&
        storeIds.map((sid) => {
          const opt = options.find((o) => o.store_id === sid);
          const acc = opt?.methods[method];
          if (!opt || !acc) return null;
          const q = quotes[sid];
          if (!q) return null;
          const amount = q.total;
          return (
            <div
              key={sid}
              className="space-y-2 rounded-xl border border-border bg-muted/30 p-3"
              data-testid="wallet-instructions"
            >
              <p className="text-sm font-semibold">
                Pay {opt.store_name}: {formatPrice(amount)}
              </p>
              {q.applies && (
                <dl
                  className="grid grid-cols-[1fr_auto] gap-y-0.5 rounded-lg bg-surface p-2 text-xs"
                  data-testid="cashout-breakdown"
                >
                  <dt className="text-muted-foreground">Order amount</dt>
                  <dd className="text-right font-semibold tabular-nums">
                    {formatPrice(Math.round(q.base))}
                  </dd>
                  <dt className="text-muted-foreground">
                    Cash-out charge ({method === "bkash" ? "1.85" : "1.5"}%)
                  </dt>
                  <dd className="text-right font-semibold tabular-nums">
                    {formatPrice(q.total - Math.round(q.base))}
                  </dd>
                  <dt className="font-semibold">Send</dt>
                  <dd className="text-right font-semibold tabular-nums">{formatPrice(q.total)}</dd>
                  <dd className="col-span-2 pt-1 text-[11px] font-semibold text-warning">
                    Cash-out charge added
                  </dd>
                </dl>
              )}
              <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 text-sm">
                <dt className="text-muted-foreground">{WALLET_LABEL[method]} number</dt>
                <dd className="flex items-center gap-2 font-semibold tabular-nums">
                  {acc.number}
                  <CopyButton value={acc.number} label={`${WALLET_LABEL[method]} number`} />
                </dd>
                <dt className="text-muted-foreground">Amount</dt>
                <dd className="flex items-center gap-2 font-semibold tabular-nums">
                  {formatPrice(amount)}
                  <CopyButton value={String(amount)} label="amount" />
                </dd>
                <dt className="text-muted-foreground">Account type</dt>
                <dd className="font-semibold">{ACCOUNT_TYPE_LABEL[acc.account_type]}</dd>
                <dt className="text-muted-foreground">Use</dt>
                <dd className="font-semibold">{ACCOUNT_TYPE_ACTION[acc.account_type]}</dd>
              </dl>
              <p className="text-xs text-muted-foreground">
                {paymentInstruction(method, acc, formatPrice(amount))}
              </p>
              <div className="space-y-1.5">
                <Label htmlFor={`trx-${sid}`}>TrxID for {opt.store_name}</Label>
                <Input
                  id={`trx-${sid}`}
                  value={trxIds[sid] ?? ""}
                  onChange={(e) => onTrxId(sid, e.target.value.toUpperCase().slice(0, 20))}
                  placeholder="e.g. 9BG7XK2LQ1"
                  autoComplete="off"
                  required
                />
              </div>
              <ProofUpload
                id={`proof-${sid}`}
                storeName={opt.store_name}
                uploaded={!!proofIds[sid]}
                onUploaded={(id) => onProof(sid, id)}
              />
            </div>
          );
        })}
      {method !== "cod" && (
        <div className="wiz-rise space-y-1.5">
          <Label htmlFor="payer-number">Your {WALLET_LABEL[method]} number</Label>
          <Input
            id="payer-number"
            type="tel"
            inputMode="numeric"
            autoComplete="tel"
            value={payerNumber}
            onChange={(e) => onPayerNumber(e.target.value.replace(/\D/g, "").slice(0, 11))}
            placeholder="01XXXXXXXXX"
            aria-invalid={payerNumber !== "" && !WALLET_NUMBER.test(payerNumber)}
            aria-describedby="payer-number-hint"
            required
          />
          <p
            id="payer-number-hint"
            className={cn(
              "text-[11px]",
              payerNumber !== "" && !WALLET_NUMBER.test(payerNumber)
                ? "text-destructive"
                : "text-muted-foreground",
            )}
          >
            {payerNumber !== "" && !WALLET_NUMBER.test(payerNumber)
              ? `Enter all 11 digits (${payerNumber.length}/11).`
              : `The ${WALLET_LABEL[method]} number you're paying from, so the seller can match your payment.`}
          </p>
        </div>
      )}

      {method !== "cod" && (
        <p className="text-[11px] text-muted-foreground">
          The seller confirms your payment by checking the TrxID. Your order shows as paid only
          after the seller verifies it.
        </p>
      )}
    </section>
  );
}

/**
 * Optional screenshot of the wallet's confirmation screen. It is uploaded privately: only
 * the seller (and CampusCart admins) can open it, through a short-lived link.
 */
function ProofUpload({
  id,
  storeName,
  uploaded,
  onUploaded,
}: {
  id: string;
  storeName: string;
  uploaded: boolean;
  onUploaded: (id: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState<string | null>(null);
  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      onUploaded(await uploadImage(file, "payment-proof"));
      setName(file.name);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-1">
      <p className="text-sm font-medium">
        Payment screenshot <span className="font-normal text-muted-foreground">(optional)</span>
      </p>
      {uploaded ? (
        <p className="flex items-center gap-2 text-xs" data-testid="proof-uploaded">
          <Check className="size-4 text-accent" aria-hidden="true" />
          <span className="min-w-0 truncate">{name ?? "Screenshot added"}</span>
          <button
            type="button"
            className="font-semibold text-primary hover:underline"
            onClick={() => {
              onUploaded(null);
              setName(null);
            }}
          >
            Remove
          </button>
        </p>
      ) : (
        <label
          htmlFor={id}
          className={cn(
            "flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground hover:bg-muted/50",
            busy && "pointer-events-none opacity-60",
          )}
        >
          {busy ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <ImagePlus className="size-4" aria-hidden="true" />
          )}
          {busy ? "Uploading…" : `Add a screenshot of your payment to ${storeName}`}
          <input
            id={id}
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              void pick(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
      )}
      <p className="text-[11px] text-muted-foreground">
        Helps the seller find your payment. Only the seller and CampusCart admins can see it.
      </p>
    </div>
  );
}

/** Copies a value (wallet number / amount) for pasting into the bKash or Nagad app. */
function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // Older browsers / insecure contexts: fall back to a hidden textarea.
      const ta = document.createElement("textarea");
      ta.value = value;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      if (!ok) return void toast.error("Couldn't copy — please copy it by hand.");
    }
    setCopied(true);
    toast.success(`Copied ${label}`);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1600);
  }
  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label={`Copy ${label}`}
      className={cn(
        "inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition-colors active:scale-95",
        copied
          ? "chip-pop border-accent/40 bg-accent/10 text-accent"
          : "border-border bg-surface text-primary hover:border-primary/40",
      )}
    >
      {copied ? (
        <Check className="size-3.5" aria-hidden="true" />
      ) : (
        <Copy className="size-3.5" aria-hidden="true" />
      )}
      {copied ? "Copied" : "Copy"}
    </button>
  );
}
