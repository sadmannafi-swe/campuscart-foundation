import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ACCOUNT_TYPES,
  ACCOUNT_TYPE_ACTION,
  ACCOUNT_TYPE_LABEL,
  WALLETS,
  WALLET_LABEL,
  WALLET_NUMBER,
  WHATSAPP_DIGITS,
  type AccountType,
  type PaymentMethods,
  type Wallet,
} from "@shared/sellerPayments";
import { cn } from "@/lib/utils";

/** Optional WhatsApp number: +880 is fixed, the seller types the other 10 digits. */
export function WhatsAppField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (digits: string) => void;
}) {
  const invalid = value !== "" && !WHATSAPP_DIGITS.test(value);
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        WhatsApp Number <span className="font-normal text-muted-foreground">(optional)</span>
      </Label>
      <div className="flex">
        <span className="grid place-items-center rounded-l-md border border-r-0 border-input bg-muted px-3 text-sm font-semibold text-muted-foreground">
          +880
        </span>
        <Input
          id={id}
          type="tel"
          inputMode="numeric"
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 10))}
          placeholder="1883240000"
          aria-invalid={invalid}
          aria-describedby={`${id}-hint`}
          className="rounded-l-none"
        />
      </div>
      <p
        id={`${id}-hint`}
        className={cn("text-[11px]", invalid ? "text-destructive" : "text-muted-foreground")}
      >
        {invalid
          ? `Enter exactly 10 digits (${value.length}/10).`
          : "Buyers can message you on WhatsApp from your product pages."}
      </p>
    </div>
  );
}

export interface WalletDraft {
  enabled: boolean;
  account_type: AccountType;
  number: string;
}
export type PaymentDraft = Record<Wallet, WalletDraft>;

export function paymentDraft(methods: PaymentMethods | null | undefined): PaymentDraft {
  return Object.fromEntries(
    WALLETS.map((w) => [
      w,
      {
        enabled: !!methods?.[w],
        account_type: methods?.[w]?.account_type ?? "personal",
        number: methods?.[w]?.number ?? "",
      },
    ]),
  ) as PaymentDraft;
}

/** API payload (null removes a wallet), or an error message for the seller. */
export function paymentPayload(
  d: PaymentDraft,
): Record<Wallet, { account_type: AccountType; number: string } | null> | string {
  const out = {} as Record<Wallet, { account_type: AccountType; number: string } | null>;
  for (const w of WALLETS) {
    const x = d[w];
    if (!x.enabled) {
      out[w] = null;
      continue;
    }
    if (!WALLET_NUMBER.test(x.number))
      return `Enter your 11-digit ${WALLET_LABEL[w]} number, e.g. 01883240000.`;
    out[w] = { account_type: x.account_type, number: x.number };
  }
  return out;
}

/** bKash / Nagad accounts buyers can pay into. Each is optional. */
export function PaymentMethodsFields({
  value,
  onChange,
}: {
  value: PaymentDraft;
  onChange: (next: PaymentDraft) => void;
}) {
  const set = (w: Wallet, patch: Partial<WalletDraft>) =>
    onChange({ ...value, [w]: { ...value[w], ...patch } });
  return (
    <div className="space-y-3">
      {WALLETS.map((w) => {
        const x = value[w];
        const invalid = x.enabled && x.number !== "" && !WALLET_NUMBER.test(x.number);
        return (
          <div key={w} className="rounded-xl border border-border p-3" data-testid={`wallet-${w}`}>
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                checked={x.enabled}
                onChange={(e) => set(w, { enabled: e.target.checked })}
                className="size-4 accent-current text-primary"
              />
              Accept {WALLET_LABEL[w]}
            </label>
            {x.enabled && (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor={`${w}-type`}>Account type</Label>
                  <select
                    id={`${w}-type`}
                    value={x.account_type}
                    onChange={(e) => set(w, { account_type: e.target.value as AccountType })}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    {ACCOUNT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {ACCOUNT_TYPE_LABEL[t]}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-muted-foreground">
                    Buyers will use “{ACCOUNT_TYPE_ACTION[x.account_type]}”.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`${w}-number`}>{WALLET_LABEL[w]} account number</Label>
                  <Input
                    id={`${w}-number`}
                    type="tel"
                    inputMode="numeric"
                    value={x.number}
                    onChange={(e) =>
                      set(w, { number: e.target.value.replace(/\D/g, "").slice(0, 11) })
                    }
                    placeholder="01883240000"
                    aria-invalid={invalid}
                  />
                  {invalid && (
                    <p className="text-[11px] text-destructive">Enter an 11-digit number.</p>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
