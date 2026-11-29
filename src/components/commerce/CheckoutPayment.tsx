import { useQuery } from "@tanstack/react-query";
import { Banknote, Smartphone } from "lucide-react";
import {
  ACCOUNT_TYPE_ACTION,
  ACCOUNT_TYPE_LABEL,
  WALLETS,
  WALLET_LABEL,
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
}: {
  items: CartItem[];
  options: StorePaymentOptions[];
  wallets: Wallet[];
  method: CheckoutMethod;
  onMethod: (m: CheckoutMethod) => void;
  trxIds: Record<string, string>;
  onTrxId: (storeId: string, trx: string) => void;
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
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="text-muted-foreground">{WALLET_LABEL[method]} number</dt>
                <dd className="font-semibold tabular-nums">{acc.number}</dd>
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
        <p className="text-[11px] text-muted-foreground">
          The seller confirms your payment by checking the TrxID. Your order shows as paid only
          after the seller verifies it.
        </p>
      )}
    </section>
  );
}
