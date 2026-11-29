import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, ArrowRight, CalendarClock } from "lucide-react";
import type { SellerFeeMonth } from "@shared/types";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/lib/format";
import { dhakaDate, feeStatusMeta, monthName, useSellerOutstandingFees } from "@/lib/payments";
import { cn } from "@/lib/utils";

const lastDayOf = (f: SellerFeeMonth) =>
  dhakaDate(new Date(new Date(f.due_at).getTime() - 1).toISOString());

/**
 * Shown each time the seller opens the dashboard while a previous month's platform
 * fee is due or overdue (oldest first). Never for upcoming months, ৳0 months, or a
 * fee whose payment is already waiting for verification — the server decides.
 */
export function UnpaidFeePopup({ userId }: { userId: string | undefined }) {
  const { data } = useSellerOutstandingFees(userId);
  const [open, setOpen] = useState(false);
  const fees = data?.fees ?? [];
  const first = fees[0];

  useEffect(() => {
    if (first) setOpen(true);
  }, [first?.month]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!first) return null;
  const overdue = first.status === "overdue";
  const label = monthName(first.month);
  const shortMonth = label.split(" ")[0];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-md" data-testid="fee-popup">
        <DialogHeader className="text-left">
          <span
            className={cn(
              "mb-1 grid size-11 place-items-center rounded-2xl",
              overdue ? "bg-destructive/10 text-destructive" : "bg-warning/15 text-warning",
            )}
          >
            {overdue ? (
              <AlertTriangle className="size-5" aria-hidden="true" />
            ) : (
              <CalendarClock className="size-5" aria-hidden="true" />
            )}
          </span>
          <DialogTitle className="font-display text-xl leading-snug">
            Your {label} Platform Fee Is {overdue ? "Overdue" : "Due"}
          </DialogTitle>
          <DialogDescription>
            {overdue
              ? "The deadline has passed. Please pay now to get your store published again."
              : "Please complete your payment to keep your store active."}
          </DialogDescription>
        </DialogHeader>

        <dl className="divide-y divide-border rounded-2xl border border-border text-sm">
          <Line label="Billing month" value={label} />
          <Line label={`Your ${shortMonth} sales`} value={formatPrice(first.eligible_sales)} />
          <Line
            label={`Platform fee (${first.commission_percent}%)`}
            value={formatPrice(first.fee)}
            strong
          />
          <Line label="Payment deadline" value={lastDayOf(first)} danger={overdue} />
          <Line
            label="Status"
            value={
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-xs font-semibold",
                  feeStatusMeta[first.status].className,
                )}
              >
                {feeStatusMeta[first.status].label}
              </span>
            }
          />
        </dl>

        {fees.length > 1 && (
          <div className="rounded-2xl bg-muted/50 p-3">
            <p className="text-xs font-semibold">
              {fees.length - 1} more unpaid month{fees.length > 2 ? "s" : ""} · total{" "}
              {formatPrice(data!.total)}
            </p>
            <ul className="mt-1.5 space-y-1">
              {fees.slice(1).map((f) => (
                <li key={f.month}>
                  <Link
                    to="/sell/dashboard/payments"
                    search={{ month: f.month, pay: true }}
                    className="flex items-center justify-between gap-2 text-xs hover:text-primary"
                  >
                    <span>
                      {monthName(f.month)} · {feeStatusMeta[f.status].label}
                    </span>
                    <span className="font-semibold tabular-nums">{formatPrice(f.fee)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <Button variant="ghost" className="sm:flex-1" onClick={() => setOpen(false)}>
            Later
          </Button>
          <Button
            asChild
            size="lg"
            variant={overdue ? "destructive" : "default"}
            className="sm:flex-[2]"
          >
            <Link
              to="/sell/dashboard/payments"
              search={{ month: first.month, pay: true }}
              data-testid="fee-popup-pay"
            >
              Pay Platform Fee <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Line({
  label,
  value,
  strong,
  danger,
}: {
  label: string;
  value: React.ReactNode;
  strong?: boolean;
  danger?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "text-right font-semibold tabular-nums",
          strong && "font-display text-lg",
          danger && "text-destructive",
        )}
      >
        {value}
      </dd>
    </div>
  );
}
