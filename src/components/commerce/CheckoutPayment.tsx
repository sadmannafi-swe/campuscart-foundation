import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Banknote, Check, Copy, Smartphone } from "lucide-react";
import { toast } from "sonner";
import {
  ACCOUNT_TYPE_ACTION,
  ACCOUNT_TYPE_LABEL,
  WALLETS,
  WALLET_LABEL,
  WALLET_NUMBER,
  paymentInstruction,
  type StorePaymentOptions,
  type Wallet,
} from "@shared/sellerPayments";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiPost } from "@/lib/api";
import type { CartItem } from "@/lib/cart";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";

export type CheckoutMethod = "cod" | Wallet;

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
  items,
  options,
  wallets,
  method,
  onMethod,
  trxIds,
  onTrxId,
  payerNumber,
  onPayerNumber,
}: {
  items: CartItem[];
  options: StorePaymentOptions[];
  wallets: Wallet[];
  method: CheckoutMethod;
  onMethod: (m: CheckoutMethod) => void;
  trxIds: Record<string, string>;
  onTrxId: (storeId: string, trx: string) => void;
  payerNumber: string;
  onPayerNumber: (n: string) => void;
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
        {choices.map((c) => (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={method === c.id}
            onClick={() => onMethod(c.id)}
            className={cn(
              "flex items-start gap-2 rounded-xl border border-border p-3 text-left transition-colors hover:border-primary/50",
              method === c.id && "border-primary bg-primary-soft/50",
            )}
          >
            {c.id === "cod" ? (
              <Banknote className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            ) : (
              <Smartphone className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            )}
            <span>
              <span className="block text-sm font-semibold">{c.label}</span>
              <span className="block text-[11px] text-muted-foreground">{c.hint}</span>
            </span>
          </button>
        ))}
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
          const amount = items
            .filter((i) => i.storeId === sid)
            .reduce((n, i) => n + i.price * i.quantity, 0);
          return (
            <div
              key={sid}
              className="space-y-2 rounded-xl border border-border bg-muted/30 p-3"
              data-testid="wallet-instructions"
            >
              <p className="text-sm font-semibold">
                Pay {opt.store_name}: {formatPrice(amount)}
              </p>
              <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 text-sm">
                <dt className="text-muted-foreground">{WALLET_LABEL[method]} number</dt>
                <dd className="flex items-center gap-2 font-semibold tabular-nums">
                  {acc.number}
                  <CopyButton value={acc.number} label={`${WALLET_LABEL[method]} number`} />
                </dd>
                <dt className="text-muted-foreground">Amount</dt>
                <dd className="flex items-center gap-2 font-semibold tabular-nums">
                  {formatPrice(amount)}
                  <CopyButton value={String(Math.round(amount * 100) / 100)} label="amount" />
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
