import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowDown,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Loader2,
  Megaphone,
  Package,
  Percent,
  Receipt,
  Star,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  FEE_MESSAGES,
  PLATFORM_FEE_PERCENT,
  PROMOTION_PACKAGES,
  type PlatformInvoice,
  type PromotionPackage,
  type SellerPaymentsOverview,
  type SellerPromotion,
} from "@shared/types";
import { SellerShell } from "@/components/seller/SellerShell";
import { PaymentForm, type PaymentTarget } from "@/components/payments/PaymentForm";
import { FIRST_MONTH, addMonth, dhakaMonthKey, isMonthKey } from "@/lib/months";
import { SellerMonthFee } from "@/components/payments/SellerMonthFee";
import { useCountUp } from "@/components/analytics/Charts";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { formatPrice } from "@/lib/format";
import {
  dhakaDate,
  dhakaDateTime,
  lastDay,
  methodLabel,
  monthName,
  paymentStatusMeta,
  periodLabel,
  promotionStatusMeta,
  submissionStatusMeta,
  useSellerPaymentActions,
  useSellerPayments,
} from "@/lib/payments";
import { cn } from "@/lib/utils";

interface PaymentsSearch {
  /** sales month to show in the monthly fee picker (YYYY-MM) */
  month?: string | undefined;
  /** open the payment form for that month straight away (from the dashboard popup) */
  pay?: boolean | undefined;
}

export const Route = createFileRoute("/sell/dashboard/payments")({
  validateSearch: (s: Record<string, unknown>): PaymentsSearch => ({
    month: isMonthKey(s["month"]) ? s["month"] : undefined,
    pay: s["pay"] === true || s["pay"] === "1" || s["pay"] === 1 ? true : undefined,
  }),
  component: SellerPaymentsPage,
});

/** By default: last month — the newest month whose fee can be paid. */
const defaultFeeMonth = () => {
  const prev = addMonth(dhakaMonthKey(), -1);
  return prev < FIRST_MONTH ? FIRST_MONTH : prev;
};

/* ------------------------------------------------------------------ helpers */

const DAY = 86_400_000;
const DHAKA = 6 * 3600_000;
/** The fee rule, exactly as billing applies it: 5% of eligible sales, to the poisha. */
const feeOf = (sales: number) => Math.round(((sales * PLATFORM_FEE_PERCENT) / 100) * 100) / 100;
const taka = (n: number) =>
  `৳${n.toLocaleString("en-US", { maximumFractionDigits: n % 1 ? 2 : 0 })}`;
const shortMonth = (key: string) => monthName(key).split(" ")[0]!;
const nextMonth = (key: string) => {
  const [y, m] = key.split("-").map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};
/** Start / end (exclusive) instants of a Dhaka calendar month. */
const monthBounds = (key: string) => {
  const [y, m] = key.split("-").map(Number) as [number, number];
  return { start: Date.UTC(y, m - 1, 1) - DHAKA, end: Date.UTC(y, m, 1) - DHAKA };
};
const daysLeft = (iso: string) => Math.ceil((new Date(iso).getTime() - Date.now()) / DAY);
const packageMax = (id: string) => PROMOTION_PACKAGES.find((p) => p.id === id)?.max_products ?? 0;
const isPayable = (i: PlatformInvoice) =>
  (i.status === "pending" || i.status === "rejected") && i.fee > 0;

function Chip({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
        className,
      )}
    >
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ page */

const SECTIONS = [
  { id: "pay-overview", label: "Overview" },
  { id: "pay-bills", label: "Bills" },
  { id: "pay-promote", label: "Promote" },
  { id: "pay-history", label: "History" },
] as const;

function SellerPaymentsPage() {
  const { user } = useAuth();
  const { data, isLoading, isError } = useSellerPayments(user?.id);
  const [target, setTarget] = useState<PaymentTarget | null>(null);
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/sell/dashboard/payments" });
  // Local state answers at once; the URL follows so the choice survives a refresh.
  const [feeMonth, setFeeMonthState] = useState(() => search.month ?? defaultFeeMonth());
  const setFeeMonth = (month: string) => {
    setFeeMonthState(month);
    void navigate({ search: { month }, replace: true, resetScroll: false });
  };

  // Coming from the dashboard popup: bring the chosen month into view.
  useEffect(() => {
    if (!search.month || !data) return;
    document.getElementById("pay-bills")?.scrollIntoView({ block: "start" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!data]);

  const payInvoice = (inv: PlatformInvoice) =>
    setTarget({
      type: "platform_fee",
      invoice_id: inv.id,
      title: `${monthName(inv.billing_month)} platform fee · ${inv.commission_percent}% of ${formatPrice(inv.eligible_sales)}`,
      expected: inv.fee,
    });

  return (
    <SellerShell title="Payments">
      {isLoading ? (
        <PageSkeleton />
      ) : isError || !data ? (
        <div className="card-surface px-4 py-10 text-center text-sm text-destructive">
          Couldn't load your payments. Please refresh.
        </div>
      ) : (
        <div className="space-y-4">
          <SectionNav />
          <BalanceHero data={data} onPayInvoice={payInvoice} />
          {data.methods.length === 0 && (
            <div
              role="status"
              className="rounded-xl border border-warning/40 bg-warning/10 px-3.5 py-2.5 text-xs"
            >
              <span className="font-semibold">Payments are paused for a moment. </span>
              CampusCart hasn't switched on its bKash/Nagad numbers yet. Your bills and requests are
              kept — come back soon and tap Pay.
            </div>
          )}
          <FeeExplainer data={data} />
          <BillsSection
            data={data}
            onPay={payInvoice}
            picker={
              <SellerMonthFee
                userId={user?.id}
                month={feeMonth}
                onMonthChange={setFeeMonth}
                autoPay={!!search.pay}
                onPay={setTarget}
              />
            }
          />
          <PromotionsSection data={data} onPay={setTarget} />
          <HistorySection data={data} />
        </div>
      )}
      <PaymentForm target={target} methods={data?.methods ?? []} onClose={() => setTarget(null)} />
    </SellerShell>
  );
}

/** Sticky jump links with scroll-spy, so long pages stay quick to move around. */
function SectionNav() {
  const [active, setActive] = useState<string>(SECTIONS[0].id);
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        const top = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) setActive(top.target.id);
      },
      { rootMargin: "-120px 0px -55% 0px" },
    );
    SECTIONS.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, []);
  return (
    <nav
      aria-label="Payments sections"
      className="sticky top-14 z-20 -mx-4 border-b border-border bg-background/90 px-4 py-2 backdrop-blur"
    >
      <ul className="flex gap-1 overflow-x-auto">
        {SECTIONS.map((s) => (
          <li key={s.id}>
            <a
              href={`#${s.id}`}
              onClick={(e) => {
                e.preventDefault();
                document
                  .getElementById(s.id)
                  ?.scrollIntoView({ behavior: "smooth", block: "start" });
                setActive(s.id);
              }}
              aria-current={active === s.id ? "true" : undefined}
              className={cn(
                "block whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition-colors",
                active === s.id
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {s.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/* ------------------------------------------------------------------ balance */

/** What the seller owes right now, the next deadline, and the one action to take. */
function BalanceHero({
  data,
  onPayInvoice,
}: {
  data: SellerPaymentsOverview;
  onPayInvoice: (inv: PlatformInvoice) => void;
}) {
  const payable = data.invoices.filter(isPayable).sort((a, b) => a.due_at.localeCompare(b.due_at));
  const due = payable.reduce((n, i) => n + i.fee, 0);
  const next = payable[0];
  const awaiting = data.invoices.filter((i) => i.status === "submitted").length;
  const promosToPay = data.promotions.filter(
    (p) => p.status === "awaiting_payment" || p.status === "payment_rejected",
  ).length;
  const shown = useCountUp(due);
  const overdue = !!next && (next.overdue || daysLeft(next.due_at) <= 0);
  const left = next ? daysLeft(next.due_at) : 0;

  return (
    <section
      id="pay-overview"
      aria-label="Balance"
      className={cn(
        "pay-hero relative scroll-mt-28 overflow-hidden rounded-2xl p-4 text-primary-foreground shadow-[var(--shadow-card)] sm:p-5",
        data.fee_suspended || overdue
          ? "bg-gradient-to-br from-destructive to-[oklch(0.45_0.17_25)]"
          : "bg-gradient-to-br from-primary to-[oklch(0.38_0.09_265)]",
      )}
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider opacity-80">
            {due > 0 ? "Platform fee to pay" : "Amount due"}
          </p>
          <p className="font-display text-3xl font-semibold tabular-nums" data-testid="amount-due">
            {taka(Math.round(shown * 100) / 100)}
          </p>
          <p className="mt-0.5 text-xs opacity-85">
            {data.fee_suspended
              ? "Your store is unpublished until this is paid and verified. Products and orders are safe."
              : next
                ? overdue
                  ? `${monthName(next.billing_month)} fee is overdue — pay now to keep your store published.`
                  : `${monthName(next.billing_month)} fee · due by ${lastDay(next.due_at)} · ${left} day${left === 1 ? "" : "s"} left`
                : awaiting
                  ? "Your payment is with CampusCart for verification."
                  : "Nothing to pay right now. You only pay when you make sales."}
          </p>
        </div>
        {next ? (
          <button
            type="button"
            onClick={() => onPayInvoice(next)}
            className={cn(
              "flex items-center gap-1.5 rounded-full bg-primary-foreground px-4 py-2.5 text-sm font-semibold text-primary shadow-sm transition-transform hover:scale-[1.03] active:scale-95",
              overdue && "pay-pulse text-destructive",
            )}
          >
            Pay {taka(next.fee)}
          </button>
        ) : (
          <span className="flex items-center gap-1.5 rounded-full bg-primary-foreground/15 px-3 py-2 text-xs font-semibold">
            <CheckCircle2 className="size-4" aria-hidden="true" />
            {awaiting ? "Awaiting verification" : "All settled"}
          </span>
        )}
      </div>
      {(awaiting > 0 || promosToPay > 0 || payable.length > 1) && (
        <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-semibold">
          {payable.length > 1 && (
            <span className="rounded-full bg-primary-foreground/15 px-2.5 py-1">
              {payable.length} bills · oldest first
            </span>
          )}
          {awaiting > 0 && (
            <span className="rounded-full bg-primary-foreground/15 px-2.5 py-1">
              {awaiting} payment{awaiting === 1 ? "" : "s"} being verified
            </span>
          )}
          {promosToPay > 0 && (
            <a
              href="#pay-promote"
              className="rounded-full bg-primary-foreground/15 px-2.5 py-1 underline-offset-2 hover:underline"
            >
              {promosToPay} promotion{promosToPay === 1 ? "" : "s"} awaiting payment
            </a>
          )}
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ fee explainer */

function FeeExplainer({ data }: { data: SellerPaymentsOverview }) {
  const cur = data.current_month;
  const next = nextMonth(cur.month);
  const sales = useCountUp(cur.sales);
  const fee = useCountUp(cur.estimated_fee);
  const { start, end } = monthBounds(cur.month);
  const progress = Math.min(100, Math.max(2, ((Date.now() - start) / (end - start)) * 100));
  const daysToBill = Math.max(0, Math.ceil((end - Date.now()) / DAY));
  const [open, setOpen] = useState(false);

  return (
    <section aria-labelledby="fee-h" className="card-surface pay-rise overflow-hidden">
      <div className="p-4">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
            <Percent className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 id="fee-h" className="font-display text-lg font-semibold leading-tight">
              You only pay when you sell
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              CampusCart's platform fee is {PLATFORM_FEE_PERCENT}% of your completed (delivered)
              sales. No sales, no fee.
            </p>
          </div>
        </div>

        <ul className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[
            [`${PLATFORM_FEE_PERCENT}%`, "of delivered sales"],
            ["৳0", "when you have no sales"],
            ["No", "fixed or monthly fee"],
          ].map(([big, small], i) => (
            <li
              key={small}
              className="pay-rise rounded-xl bg-muted/60 px-2 py-2.5"
              style={{ animationDelay: `${80 + i * 70}ms` }}
            >
              <p className="font-display text-lg font-semibold text-primary">{big}</p>
              <p className="text-[11px] leading-tight text-muted-foreground">{small}</p>
            </li>
          ))}
        </ul>
      </div>

      {/* this month, live */}
      <div className="border-t border-border bg-muted/30 p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold">
            {monthName(cur.month)} so far
            {!cur.billable && (
              <span className="ml-1.5 rounded-full bg-accent/12 px-1.5 py-0.5 text-[10px] font-bold text-accent">
                FREE MONTH
              </span>
            )}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {cur.billable ? `Billed 1 ${shortMonth(next)} · in ${daysToBill} days` : "Launch offer"}
          </p>
        </div>
        {cur.billable ? (
          <>
            <div className="mt-2 flex items-end gap-2" data-testid="month-calc">
              <div>
                <p className="text-[11px] text-muted-foreground">Delivered sales</p>
                <p className="font-display text-xl font-semibold tabular-nums">
                  {taka(Math.round(sales))}
                </p>
              </div>
              <span className="pb-1 text-sm text-muted-foreground">
                × {PLATFORM_FEE_PERCENT}% =
              </span>
              <div>
                <p className="text-[11px] text-muted-foreground">Fee so far</p>
                <p className="font-display text-xl font-semibold tabular-nums text-primary">
                  {taka(Math.round(fee * 100) / 100)}
                </p>
              </div>
            </div>
            <div
              className="mt-3 h-1.5 overflow-hidden rounded-full bg-border"
              role="img"
              aria-label={`${Math.round(progress)}% of ${monthName(cur.month)} has passed`}
            >
              <div
                className="pay-fill h-full rounded-full bg-primary"
                style={{ width: `${progress}%` }}
              />
            </div>
            <ol className="mt-2 grid grid-cols-3 gap-1 text-[10px] text-muted-foreground">
              <li>
                <b className="block text-foreground">Sell</b>1–{lastDayOfMonth(cur.month)}{" "}
                {shortMonth(cur.month)}
              </li>
              <li className="text-center">
                <b className="block text-foreground">Bill</b>1 {shortMonth(next)}
              </li>
              <li className="text-right">
                <b className="block text-foreground">Pay by</b>10 {shortMonth(next)}
              </li>
            </ol>
          </>
        ) : (
          <p className="mt-2 text-sm font-semibold text-accent" data-testid="month-calc">
            {cur.month === "2027-01"
              ? FEE_MESSAGES.january_free
              : "No platform fee on this month's sales."}
          </p>
        )}
        {cur.billable && cur.month === "2027-02" && (
          <p className="mt-2 text-xs font-medium text-foreground" data-testid="month-note">
            {FEE_MESSAGES.february_calculating}
          </p>
        )}
        {cur.billable && cur.sales === 0 && (
          <p className="mt-2 text-xs text-muted-foreground" data-testid="month-no-sales">
            {FEE_MESSAGES.no_sales}
          </p>
        )}
        {!cur.billable && (
          <p className="mt-2 text-[11px] text-muted-foreground">
            Sales before {monthName(data.billing_starts)} are free. The {PLATFORM_FEE_PERCENT}% fee
            starts with {monthName(data.billing_starts)} sales; the first bill is payable 1–10{" "}
            {monthName(nextMonth(data.billing_starts))}.
          </p>
        )}
      </div>

      <FeeCalculator initial={cur.sales} />

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between border-t border-border px-4 py-2.5 text-xs font-semibold text-primary hover:bg-muted/40"
      >
        What counts as a sale?
        <ChevronDown
          className={cn("size-4 transition-transform duration-300", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>
      <div
        className={cn(
          "grid transition-[grid-template-rows] duration-300 ease-out",
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}
      >
        <div className="overflow-hidden">
          <ul className="space-y-1.5 px-4 pb-4 text-xs">
            <Rule ok>Delivered orders — the product prices buyers paid.</Rule>
            <Rule ok>Counted in the month the order was delivered (Bangladesh time).</Rule>
            <Rule>Delivery charges are never charged a fee.</Rule>
            <Rule>Confirmed (not yet delivered) and cancelled orders don't count.</Rule>
            <Rule>Refunded amounts are taken off before the fee is worked out.</Rule>
            <Rule ok>
              A month with no delivered sales has a ৳0 bill — nothing to pay, no deadline.
            </Rule>
            <li className="flex gap-2 rounded-lg bg-destructive/5 p-2 text-muted-foreground">
              <AlertTriangle
                className="mt-px size-3.5 shrink-0 text-destructive"
                aria-hidden="true"
              />
              A bill not paid by the 10th unpublishes your store until the payment is verified.
            </li>
          </ul>
        </div>
      </div>
      <a
        href="#pay-bills"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("pay-bills")?.scrollIntoView({ behavior: "smooth" });
        }}
        className="flex items-center justify-center gap-1 border-t border-border py-2.5 text-xs font-semibold text-muted-foreground hover:bg-muted/40 hover:text-foreground"
      >
        See your monthly bills <ArrowDown className="size-3.5" aria-hidden="true" />
      </a>
    </section>
  );
}

const lastDayOfMonth = (key: string) => {
  const { start, end } = monthBounds(key);
  return Math.round((end - start) / DAY);
};

function Rule({ ok, children }: { ok?: boolean; children: ReactNode }) {
  return (
    <li className="flex gap-2">
      {ok ? (
        <Check className="mt-px size-3.5 shrink-0 text-accent" aria-hidden="true" />
      ) : (
        <X className="mt-px size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      )}
      <span>{children}</span>
    </li>
  );
}

/** "What would I pay?" — the same 5% rule applied to any amount the seller types. */
function FeeCalculator({ initial }: { initial: number }) {
  const [amount, setAmount] = useState(() => (initial > 0 ? Math.round(initial) : 5000));
  const max = Math.max(50000, Math.ceil((initial * 2) / 1000) * 1000);
  const fee = useCountUp(feeOf(amount), 350);
  return (
    <div className="border-t border-border px-4 py-3">
      <label htmlFor="fee-calc" className="text-xs font-semibold">
        Try it: if you sell
      </label>
      <div className="mt-1.5 flex items-center gap-3">
        <input
          id="fee-calc"
          type="range"
          min={0}
          max={max}
          step={100}
          value={Math.min(amount, max)}
          onChange={(e) => setAmount(Number(e.target.value))}
          className="pay-range h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-border accent-[var(--primary)]"
        />
        <div className="relative w-28">
          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
            ৳
          </span>
          <input
            aria-label="Sales amount"
            type="number"
            inputMode="numeric"
            min={0}
            value={amount}
            onChange={(e) => setAmount(Math.max(0, Number(e.target.value) || 0))}
            className="h-8 w-full rounded-lg border border-input bg-surface pl-6 pr-2 text-sm font-semibold tabular-nums"
          />
        </div>
      </div>
      <p className="mt-1.5 text-xs text-muted-foreground" aria-live="polite">
        you pay{" "}
        <b className="font-display text-sm text-foreground tabular-nums" data-testid="calc-fee">
          {taka(Math.round(fee * 100) / 100)}
        </b>{" "}
        and keep{" "}
        <b className="text-foreground tabular-nums">
          {taka(Math.round((amount - feeOf(amount)) * 100) / 100)}
        </b>
        {amount === 0 && " — no sales, no fee."}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ bills */

function BillsSection({
  data,
  onPay,
  picker,
}: {
  data: SellerPaymentsOverview;
  onPay: (inv: PlatformInvoice) => void;
  picker: ReactNode;
}) {
  const [all, setAll] = useState(false);
  const list = all ? data.invoices : data.invoices.slice(0, 4);
  return (
    <section id="pay-bills" aria-labelledby="bills-h" className="scroll-mt-28">
      <SectionTitle
        id="bills-h"
        icon={<Receipt className="size-4" />}
        title="Monthly platform fee"
        hint="Each month's fee is paid in the next month, from the 1st to the 10th."
      />
      {picker}
      <p className="mb-2 mt-4 text-xs font-semibold text-muted-foreground">All your bills</p>
      {data.invoices.length === 0 ? (
        <div className="card-surface px-4 py-8 text-center text-sm text-muted-foreground">
          No bills yet. Your first bill appears on the 1st after a month with delivered sales.
        </div>
      ) : (
        <ul className="card-surface divide-y divide-border overflow-hidden">
          {list.map((inv, i) => (
            <BillRow key={inv.id} inv={inv} index={i} onPay={onPay} />
          ))}
        </ul>
      )}
      {data.invoices.length > 4 && (
        <button
          type="button"
          onClick={() => setAll((a) => !a)}
          className="mt-2 w-full text-center text-xs font-semibold text-primary hover:underline"
        >
          {all ? "Show fewer" : `Show all ${data.invoices.length} bills`}
        </button>
      )}
    </section>
  );
}

function BillRow({
  inv,
  index,
  onPay,
}: {
  inv: PlatformInvoice;
  index: number;
  onPay: (inv: PlatformInvoice) => void;
}) {
  const [open, setOpen] = useState(false);
  const meta = paymentStatusMeta[inv.display_status];
  const payable = isPayable(inv);
  const left = daysLeft(inv.due_at);
  const zero = inv.fee <= 0;
  return (
    <li className="pay-rise" style={{ animationDelay: `${index * 50}ms` }} data-testid="bill-row">
      <div className="flex items-center gap-3 px-4 py-3">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-center leading-none">
            <span>
              <span className="block text-[10px] font-semibold uppercase text-muted-foreground">
                {shortMonth(inv.billing_month).slice(0, 3)}
              </span>
              <span className="block text-xs font-bold">{inv.billing_month.slice(2, 4)}</span>
            </span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              <span className="truncate text-sm font-semibold">{monthName(inv.billing_month)}</span>
              <Chip className={meta.className}>{meta.label}</Chip>
            </span>
            <span className="block text-[11px] leading-snug text-muted-foreground">
              {formatPrice(inv.eligible_sales)} sales × {inv.commission_percent}%
              {payable && !zero && (
                <span
                  className={cn("font-semibold", left <= 3 ? "text-destructive" : "text-warning")}
                >
                  {" "}
                  · {left > 0 ? `due in ${left} day${left === 1 ? "" : "s"}` : "overdue"}
                </span>
              )}
              {inv.status === "submitted" && " · being verified"}
            </span>
          </span>
          <span className="shrink-0 text-right">
            <span className="block font-display text-base font-semibold tabular-nums">
              {zero ? "৳0" : formatPrice(inv.fee)}
            </span>
            <ChevronDown
              className={cn(
                "ml-auto size-3.5 text-muted-foreground transition-transform duration-300",
                open && "rotate-180",
              )}
              aria-hidden="true"
            />
          </span>
        </button>
        {payable && (
          <Button size="sm" className="shrink-0" onClick={() => onPay(inv)}>
            {inv.status === "rejected" ? "Pay again" : "Pay"}
          </Button>
        )}
      </div>
      <div
        className={cn(
          "grid transition-[grid-template-rows] duration-300 ease-out",
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}
      >
        <div className="overflow-hidden">
          <dl className="mx-4 mb-3 grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl bg-muted/40 p-3 text-xs sm:grid-cols-4">
            <Detail label="Sales period" value={periodLabel(inv.period_start, inv.period_end)} />
            <Detail label="Delivered orders" value={String(inv.order_count)} />
            <Detail label="Deadline" value={zero ? "No payment needed" : lastDay(inv.due_at)} />
            <Detail
              label="Paid"
              value={
                inv.paid_at
                  ? `${formatPrice(inv.paid_amount ?? 0)} · ${dhakaDate(inv.paid_at)}`
                  : "—"
              }
            />
          </dl>
          {inv.status === "rejected" && (
            <p className="mx-4 mb-3 text-xs text-destructive">
              Your last payment for this bill couldn't be verified — see History for the reason,
              then pay again.
            </p>
          )}
        </div>
      </div>
    </li>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}

function SectionTitle({
  id,
  icon,
  title,
  hint,
  right,
}: {
  id: string;
  icon: ReactNode;
  title: string;
  hint?: string;
  right?: ReactNode;
}) {
  return (
    <div className="mb-2 flex items-end justify-between gap-3">
      <div>
        <h2 id={id} className="flex items-center gap-2 text-base font-semibold">
          <span className="text-primary">{icon}</span>
          {title}
        </h2>
        {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
      </div>
      {right}
    </div>
  );
}

/* ------------------------------------------------------------------ promotions */

function PromotionsSection({
  data,
  onPay,
}: {
  data: SellerPaymentsOverview;
  onPay: (t: PaymentTarget) => void;
}) {
  const [pkg, setPkg] = useState<PromotionPackage | null>(null);
  const canBuy = data.store_status === "approved";
  const payPromotion = (p: SellerPromotion) =>
    onPay({
      type: "promotion",
      promotion_id: p.id,
      title: `${p.package_name} · ${p.duration_days} days · ${p.products.length} product${p.products.length === 1 ? "" : "s"}`,
      expected: p.price,
    });
  const visible = data.promotions.filter((p) => p.status !== "cancelled");
  const pickerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (pkg) pickerRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [pkg]);

  return (
    <section id="pay-promote" aria-labelledby="promo-h" className="scroll-mt-28">
      <SectionTitle
        id="promo-h"
        icon={<Megaphone className="size-4" />}
        title="Promote your store"
        hint="Your store is featured automatically; you choose which products to feature."
      />

      {visible.length > 0 && (
        <ul className="mb-3 space-y-2">
          {visible.map((p) => (
            <PromotionRow key={p.id} p={p} onPay={() => payPromotion(p)} />
          ))}
        </ul>
      )}

      <div
        role="radiogroup"
        aria-label="Promotion packages"
        className="-mx-4 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-4 sm:overflow-visible sm:px-0"
      >
        {data.packages.map((p, i) => {
          const on = pkg?.id === p.id;
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={!canBuy}
              onClick={() => setPkg(on ? null : p)}
              className={cn(
                "pay-rise card-surface relative flex w-[46%] shrink-0 snap-start flex-col items-start p-3.5 text-left transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-card-hover)] disabled:pointer-events-none disabled:opacity-55 sm:w-auto",
                on ? "border-primary ring-2 ring-primary/25" : "border-border",
              )}
              style={{ animationDelay: `${i * 60}ms` }}
              data-testid="package"
            >
              {on && (
                <span className="absolute right-2.5 top-2.5 grid size-5 place-items-center rounded-full bg-primary text-primary-foreground">
                  <Check className="size-3" aria-hidden="true" />
                </span>
              )}
              <span className="text-xs font-semibold text-muted-foreground">{p.name}</span>
              <span className="mt-0.5 font-display text-2xl font-semibold">
                {formatPrice(p.price)}
              </span>
              <span className="mt-2 flex items-center gap-1 text-xs">
                <CalendarClock className="size-3.5 text-primary" aria-hidden="true" />
                {p.days} days ({p.days * 24} h)
              </span>
              <span className="mt-0.5 flex items-center gap-1 text-xs">
                <Package className="size-3.5 text-primary" aria-hidden="true" />
                up to {p.max_products} products
              </span>
              <span className="mt-2 text-[11px] text-muted-foreground">
                {taka(Math.round((p.price / p.days) * 10) / 10)} per day
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground">
        {canBuy
          ? "Starts when CampusCart verifies your payment and runs for exactly the hours shown."
          : "Promotions are available while your store is published."}
      </p>

      <div ref={pickerRef}>
        {pkg && canBuy && (
          <PackageConfirm
            key={pkg.id}
            pkg={pkg}
            onCancel={() => setPkg(null)}
            onCreated={(p) => (setPkg(null), payPromotion(p))}
          />
        )}
      </div>
    </section>
  );
}

/** Confirm a package and go to payment. Products are chosen after approval, on Products. */
function PackageConfirm({
  pkg,
  onCancel,
  onCreated,
}: {
  pkg: PromotionPackage;
  onCancel: () => void;
  onCreated: (p: SellerPromotion) => void;
}) {
  const { createPromotion } = useSellerPaymentActions();
  return (
    <div className="card-surface pay-drop mt-3 p-4" data-testid="package-confirm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">
            {pkg.name} · {pkg.days} days · {formatPrice(pkg.price)}
          </p>
          <p className="text-xs text-muted-foreground">
            What you get after CampusCart verifies your payment:
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close"
          className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted"
        >
          <X className="size-4" />
        </button>
      </div>
      <ol className="mt-3 space-y-2 text-xs">
        {[
          [
            "Your store is featured automatically",
            "It appears in Featured Stores for " + pkg.days * 24 + " hours.",
          ],
          [
            `You feature up to ${pkg.max_products} products yourself`,
            "Tap the star on any product in Products — swap them any time while it runs.",
          ],
          [
            "Without a package, products can't be featured",
            "Featuring unlocks only with an approved package.",
          ],
        ].map(([t, d], i) => (
          <li key={t} className="flex gap-2.5">
            <span className="grid size-5 shrink-0 place-items-center rounded-full bg-primary-soft text-[10px] font-bold text-primary">
              {i + 1}
            </span>
            <span>
              <b className="font-semibold">{t}</b>
              <span className="block text-muted-foreground">{d}</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
        <p className="text-sm">
          Total <span className="font-semibold">{formatPrice(pkg.price)}</span>
        </p>
        <Button
          disabled={createPromotion.isPending}
          onClick={async () => {
            try {
              onCreated(await createPromotion.mutateAsync({ package_id: pkg.id, product_ids: [] }));
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "Could not create the promotion.");
            }
          }}
        >
          {createPromotion.isPending && <Loader2 className="size-4 animate-spin" />}
          Continue to payment
        </Button>
      </div>
    </div>
  );
}

function PromotionRow({ p, onPay }: { p: SellerPromotion; onPay: () => void }) {
  const { cancelPromotion } = useSellerPaymentActions();
  const meta = promotionStatusMeta(p);
  const payable = p.status === "awaiting_payment" || p.status === "payment_rejected";
  const live = p.live_state === "live" && p.starts_at && p.expires_at;
  const pct = useMemo(() => {
    if (!live) return 0;
    const s = new Date(p.starts_at!).getTime();
    const e = new Date(p.expires_at!).getTime();
    return Math.min(100, Math.max(0, ((Date.now() - s) / (e - s)) * 100));
  }, [live, p.starts_at, p.expires_at]);
  const hoursLeft = live
    ? Math.max(0, Math.round((new Date(p.expires_at!).getTime() - Date.now()) / 3600_000))
    : 0;

  return (
    <li className="card-surface pay-rise p-3.5">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-sm font-semibold">
          {p.package_name} · {formatPrice(p.price)}
        </p>
        <Chip className={meta.className}>
          {live && (
            <span className="pay-live mr-1.5 size-1.5 rounded-full bg-accent" aria-hidden="true" />
          )}
          {meta.label}
        </Chip>
      </div>
      {p.status === "active" && p.live_state !== "ended" ? (
        <Link
          to="/sell/dashboard/products"
          className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
        >
          <Star className="size-3.5" aria-hidden="true" />
          {p.products.length} of {packageMax(p.package_id)} products featured · choose on Products
        </Link>
      ) : (
        p.products.length > 0 && (
          <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
            {p.products.map((x) => x.name).join(", ")}
          </p>
        )
      )}
      {live ? (
        <div className="mt-2">
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="pay-fill h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1 flex justify-between text-[11px] text-muted-foreground">
            <span>Ends {dhakaDateTime(p.expires_at!)}</span>
            <span className="font-semibold text-foreground">
              {hoursLeft >= 48 ? `${Math.round(hoursLeft / 24)} days left` : `${hoursLeft} h left`}
            </span>
          </p>
        </div>
      ) : (
        p.starts_at &&
        p.expires_at && (
          <p className="mt-1.5 flex items-center gap-1 text-[11px] text-muted-foreground">
            <Clock className="size-3" aria-hidden="true" />
            {dhakaDateTime(p.starts_at)} → {dhakaDateTime(p.expires_at)} ({p.duration_hours} h)
          </p>
        )
      )}
      {p.status === "payment_submitted" && (
        <p className="mt-1.5 text-[11px] font-medium text-basha">
          Payment submitted — waiting for CampusCart to verify it.
        </p>
      )}
      {payable && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          <Button size="sm" onClick={onPay}>
            {p.status === "payment_rejected" ? "Pay again" : `Pay ${formatPrice(p.price)}`}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={cancelPromotion.isPending}
            onClick={() =>
              cancelPromotion.mutate(p.id, {
                onSuccess: () => toast.success("Promotion request cancelled."),
                onError: (e) => toast.error(e instanceof Error ? e.message : "Could not cancel."),
              })
            }
          >
            Cancel request
          </Button>
        </div>
      )}
    </li>
  );
}

/* ------------------------------------------------------------------ history */

function HistorySection({ data }: { data: SellerPaymentsOverview }) {
  const [all, setAll] = useState(false);
  const list = all ? data.submissions : data.submissions.slice(0, 5);
  return (
    <section id="pay-history" aria-labelledby="hist-h" className="scroll-mt-28">
      <SectionTitle
        id="hist-h"
        icon={<Clock className="size-4" />}
        title="Payment history"
        hint="Every bKash/Nagad payment you've submitted."
      />
      {data.submissions.length === 0 ? (
        <div className="card-surface px-4 py-8 text-center text-sm text-muted-foreground">
          Your submitted payments will appear here.
        </div>
      ) : (
        <ul className="card-surface divide-y divide-border">
          {list.map((s, i) => {
            const meta = submissionStatusMeta[s.status];
            return (
              <li
                key={s.id}
                className="pay-rise flex items-start gap-3 px-4 py-3"
                style={{ animationDelay: `${i * 40}ms` }}
              >
                <span
                  className={cn(
                    "mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg text-[10px] font-bold",
                    s.method === "bkash"
                      ? "bg-[#e2136e]/10 text-[#c2185b]"
                      : "bg-[#f7941d]/12 text-[#c2620a]",
                  )}
                  aria-hidden="true"
                >
                  {s.method === "bkash" ? "bK" : "N"}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 truncate text-sm font-semibold">{s.label}</p>
                    <p className="shrink-0 text-sm font-semibold tabular-nums">
                      {formatPrice(s.submitted_amount)}
                    </p>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                    <span>{dhakaDate(s.submitted_at)}</span>
                    <span>·</span>
                    <span>{methodLabel(s.method)}</span>
                    <span>·</span>
                    <span className="font-mono">{s.trx_id}</span>
                    <Chip className={meta.className}>{meta.label}</Chip>
                  </div>
                  {s.rejection_reason && (
                    <p className="mt-1 text-xs text-destructive">{s.rejection_reason}</p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {data.submissions.length > 5 && (
        <button
          type="button"
          onClick={() => setAll((a) => !a)}
          className="mt-2 w-full text-center text-xs font-semibold text-primary hover:underline"
        >
          {all ? "Show fewer" : `Show all ${data.submissions.length} payments`}
        </button>
      )}
    </section>
  );
}

function PageSkeleton() {
  return (
    <div className="space-y-4">
      <div className="h-9 animate-pulse rounded-full bg-muted/70" />
      <div className="h-32 animate-pulse rounded-2xl bg-muted/70" />
      <div className="card-surface h-64 animate-pulse" />
      <div className="card-surface h-40 animate-pulse" />
    </div>
  );
}
