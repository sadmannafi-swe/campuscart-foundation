import { useEffect, useRef } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Info,
  Loader2,
  Lock,
} from "lucide-react";
import type { SellerFeeMonth } from "@shared/types";
import type { PaymentTarget } from "@/components/payments/PaymentForm";
import { MonthPicker } from "@/components/payments/MonthPicker";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/lib/format";
import {
  dhakaDate,
  dhakaDateTime,
  feeStatusMeta,
  methodLabel,
  monthName,
  useSellerFeeMonth,
} from "@/lib/payments";
import { cn } from "@/lib/utils";

/** "1–10 Feb 2027": when a month's fee can be paid. */
function paymentWindow(f: SellerFeeMonth) {
  const from = new Date(f.payable_from);
  const last = new Date(new Date(f.due_at).getTime() - 1);
  const mon = last.toLocaleDateString("en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "Asia/Dhaka",
  });
  const d = (x: Date) => x.toLocaleDateString("en-GB", { day: "numeric", timeZone: "Asia/Dhaka" });
  return `${d(from)}–${d(last)} ${mon}`;
}

/**
 * Month + Year selectors and the chosen month's platform fee, fetched from the
 * server: eligible sales, 5% fee, status, deadline and the one action that applies.
 * `autoPay` opens the payment form as soon as the month is payable (the dashboard
 * popup links here with it).
 */
export function SellerMonthFee({
  userId,
  month,
  onMonthChange,
  autoPay,
  onPay,
}: {
  userId: string | undefined;
  month: string;
  onMonthChange: (key: string) => void;
  autoPay: boolean;
  onPay: (t: PaymentTarget) => void;
}) {
  const { data: f, isFetching, isError } = useSellerFeeMonth(userId, month);
  const ready = f && f.month === month;
  const opened = useRef(false);

  const payTarget = (x: SellerFeeMonth): PaymentTarget | null =>
    x.invoice
      ? {
          type: "platform_fee",
          invoice_id: x.invoice.id,
          title: `${monthName(x.month)} platform fee · ${x.commission_percent}% of ${formatPrice(x.eligible_sales)}`,
          expected: x.fee,
        }
      : null;

  useEffect(() => {
    if (!autoPay || opened.current || !ready || !f.payable) return;
    const t = payTarget(f);
    if (!t) return;
    opened.current = true;
    onPay(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPay, ready, f]);

  const meta = ready ? feeStatusMeta[f.status] : null;
  return (
    <div className="card-surface overflow-hidden" data-testid="month-fee">
      <div className="border-b border-border bg-muted/30 p-3">
        <p className="mb-2 text-xs font-semibold text-muted-foreground">
          Choose the sales month you want to see or pay
        </p>
        <MonthPicker idPrefix="fee" value={month} onChange={onMonthChange} />
      </div>

      {isError && !ready ? (
        <p className="p-4 text-sm text-destructive">Couldn't load this month. Please try again.</p>
      ) : !ready ? (
        <div className="grid h-40 place-items-center">
          <Loader2 className="size-5 animate-spin text-muted-foreground" aria-hidden="true" />
        </div>
      ) : (
        <div
          key={f.month}
          className={cn("pay-rise p-4 transition-opacity", isFetching && "opacity-70")}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">Sales month</p>
              <p className="font-display text-lg font-semibold">{monthName(f.month)}</p>
            </div>
            <span
              data-testid="month-fee-status"
              className={cn(
                "shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold",
                meta!.className,
              )}
            >
              {f.status === "no_fee" ? "No Fee" : meta!.label}
            </span>
          </div>

          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <Fact label="Eligible sales" value={formatPrice(f.eligible_sales)} />
            <Fact
              label={`Platform fee (${f.commission_percent}%)`}
              value={formatPrice(f.fee)}
              strong
              testId="month-fee-amount"
            />
            <Fact
              label="Payment window"
              value={f.fee > 0 || f.status === "upcoming" ? paymentWindow(f) : "—"}
            />
            <Fact
              label="Deadline"
              value={
                f.fee > 0 || f.status === "upcoming"
                  ? dhakaDate(new Date(new Date(f.due_at).getTime() - 1).toISOString())
                  : "—"
              }
            />
          </dl>
          {f.status === "upcoming" && f.fee > 0 && (
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              Estimate so far — the final fee is fixed when the month ends.
            </p>
          )}

          <Action f={f} onPay={() => payTarget(f) && onPay(payTarget(f)!)} />
        </div>
      )}
    </div>
  );
}

function Fact({
  label,
  value,
  strong,
  testId,
}: {
  label: string;
  value: string;
  strong?: boolean;
  testId?: string;
}) {
  return (
    <div className="rounded-xl bg-muted/40 px-3 py-2">
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd
        data-testid={testId}
        className={cn("font-semibold tabular-nums", strong && "font-display text-base")}
      >
        {value}
      </dd>
    </div>
  );
}

function Note({
  tone,
  icon,
  children,
}: {
  tone: "muted" | "warn" | "danger" | "ok" | "info";
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <p
      role="status"
      data-testid="month-fee-message"
      className={cn(
        "mt-3 flex items-start gap-2 rounded-xl px-3 py-2.5 text-xs leading-relaxed",
        tone === "muted" && "bg-muted text-muted-foreground",
        tone === "warn" && "bg-warning/10 text-foreground",
        tone === "danger" && "bg-destructive/10 text-destructive",
        tone === "ok" && "bg-accent-soft text-accent",
        tone === "info" && "bg-basha-soft text-basha",
      )}
    >
      <span className="mt-0.5 shrink-0">{icon}</span>
      <span>{children}</span>
    </p>
  );
}

function Action({ f, onPay }: { f: SellerFeeMonth; onPay: () => void }) {
  const sub = f.submission;
  const icon = "size-3.5";
  switch (f.status) {
    case "upcoming":
      return (
        <>
          <Note tone="muted" icon={<Lock className={icon} aria-hidden="true" />}>
            {f.message}
          </Note>
          <Button className="mt-3 w-full" size="lg" disabled>
            Pay platform fee
          </Button>
        </>
      );
    case "no_fee":
    case "waived":
      return (
        <Note tone="muted" icon={<Info className={icon} aria-hidden="true" />}>
          <span className="font-semibold">
            {f.status === "waived" ? "Fee waived." : "No Fee Due."}
          </span>{" "}
          {f.message}
        </Note>
      );
    case "paid":
      return (
        <Note tone="ok" icon={<CheckCircle2 className={icon} aria-hidden="true" />}>
          <span className="font-semibold">Paid</span>
          {f.invoice?.paid_at && <> on {dhakaDate(f.invoice.paid_at)}</>}
          {f.invoice?.paid_amount != null && <> · {formatPrice(f.invoice.paid_amount)}</>}
          {sub && sub.status === "confirmed" && (
            <>
              {" "}
              · {methodLabel(sub.method)} · TrxID{" "}
              <span className="font-mono font-semibold">{sub.trx_id}</span> from {sub.sender_phone}
            </>
          )}
          . Nothing more to pay for this month.
        </Note>
      );
    case "pending_verification":
      return (
        <Note tone="info" icon={<Clock className={icon} aria-hidden="true" />}>
          <span className="font-semibold">Payment submitted — waiting for verification.</span>
          {sub && (
            <>
              {" "}
              {methodLabel(sub.method)} · TrxID{" "}
              <span className="font-mono font-semibold">{sub.trx_id}</span> ·{" "}
              {dhakaDateTime(sub.submitted_at)}.
            </>
          )}{" "}
          It isn't marked paid until CampusCart confirms it.
        </Note>
      );
    default: {
      // due / overdue
      const overdue = f.status === "overdue";
      return (
        <>
          {sub?.status === "rejected" && (
            <Note tone="danger" icon={<AlertTriangle className={icon} aria-hidden="true" />}>
              Your last payment (TrxID <span className="font-mono">{sub.trx_id}</span>) couldn't be
              verified{sub.rejection_reason ? `: ${sub.rejection_reason}` : ""}. Please pay again.
            </Note>
          )}
          {overdue ? (
            <Note tone="danger" icon={<AlertTriangle className={icon} aria-hidden="true" />}>
              {f.message}
            </Note>
          ) : (
            <Note tone="warn" icon={<CalendarClock className={icon} aria-hidden="true" />}>
              Pay {formatPrice(f.fee)} by{" "}
              <span className="font-semibold">
                {dhakaDate(new Date(new Date(f.due_at).getTime() - 1).toISOString())}
              </span>{" "}
              to keep your store active.
            </Note>
          )}
          <Button
            className="mt-3 w-full"
            size="lg"
            variant={overdue ? "destructive" : "default"}
            onClick={onPay}
            disabled={!f.payable}
            data-testid="month-fee-pay"
          >
            Pay {formatPrice(f.fee)}
          </Button>
        </>
      );
    }
  }
}
