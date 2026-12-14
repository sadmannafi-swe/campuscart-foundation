import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Info, Loader2, Search } from "lucide-react";
import {
  ADMIN_REVIEW_NOTE_MAX,
  VERIFICATION_LABEL,
  VERIFICATION_STATUSES,
  type VerificationStatus,
} from "@shared/paymentVerification";
import { AdminGate } from "@/components/admin/AdminGate";
import { AdminOnly } from "@/components/admin/AdminOnly";
import { PaymentDetails, PaymentSummaryCard } from "@/components/payments/PaymentRecord";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  useAdminReviewNote,
  useAdminVerification,
  useAdminVerifications,
} from "@/lib/paymentVerification";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/ccadmingo_/order-payments")({
  head: () => ({
    meta: [
      { title: "Order Payments — CampusCart Admin" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: () => (
    <AdminGate>
      <AdminOnly>
        <OrderPaymentsPage />
      </AdminOnly>
    </AdminGate>
  ),
});

function OrderPaymentsPage() {
  const [tab, setTab] = useState<VerificationStatus>("pending_verification");
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const { data, isLoading, isError, refetch } = useAdminVerifications(tab, q);

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:py-8">
        <Link
          to="/ccadmingo"
          className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" /> Admin console
        </Link>
        <h1 className="font-display text-2xl font-semibold">Order Payments</h1>
        <p className="mt-1 flex items-start gap-1.5 text-sm text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          Buyers' bKash/Nagad payments to sellers, across every store. Sellers verify or reject
          their own; here you can inspect any record, its screenshot and history, and add a review
          note.
        </p>

        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setQ(typed.trim());
          }}
        >
          <Label htmlFor="op-search" className="sr-only">
            Search payments
          </Label>
          <Input
            id="op-search"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="Order #, TrxID, buyer, phone or store"
            maxLength={60}
          />
          <Button type="submit" variant="outline" aria-label="Search payments">
            <Search className="size-4" aria-hidden="true" />
          </Button>
        </form>

        <div
          role="tablist"
          aria-label="Payment status"
          className="mt-4 grid grid-cols-3 gap-1 rounded-xl bg-muted p-1"
        >
          {VERIFICATION_STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={tab === s}
              onClick={() => setTab(s)}
              className={cn(
                "flex flex-col items-center gap-0.5 rounded-lg px-2 py-2 text-xs font-medium sm:flex-row sm:justify-center sm:gap-2 sm:text-sm",
                tab === s ? "bg-background shadow-sm" : "text-muted-foreground",
              )}
            >
              <span className="text-center leading-tight">{VERIFICATION_LABEL[s]}</span>
              <span className="min-w-6 rounded-full bg-background/80 px-1.5 text-[11px] font-semibold tabular-nums">
                {data?.counts[s] ?? "·"}
              </span>
            </button>
          ))}
        </div>

        <div role="tabpanel" className="mt-4">
          {isLoading ? (
            <div className="grid place-items-center py-12">
              <Loader2 className="size-5 animate-spin text-primary" aria-label="Loading" />
            </div>
          ) : isError ? (
            <div className="card-surface px-4 py-10 text-center text-sm">
              <p className="text-destructive">Couldn't load the payments.</p>
              <button
                type="button"
                onClick={() => void refetch()}
                className="mt-2 font-semibold text-primary hover:underline"
              >
                Try again
              </button>
            </div>
          ) : !data || data.items.length === 0 ? (
            <div className="card-surface px-4 py-12 text-center text-sm text-muted-foreground">
              {q ? "No payments match your search." : "No payments in this list."}
            </div>
          ) : (
            <ul className="card-surface divide-y divide-border overflow-hidden">
              {data.items.map((item) => (
                <PaymentSummaryCard
                  key={item.order_id}
                  item={item}
                  onOpen={() => setOpenId(item.order_id)}
                  extra={
                    <span className="text-xs text-muted-foreground">
                      {item.store_name} · seller {item.seller_name || "—"}
                      {item.decided_by_name ? ` · decided by ${item.decided_by_name}` : ""}
                    </span>
                  }
                />
              ))}
            </ul>
          )}
        </div>
      </div>
      <AdminPaymentDialog orderId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}

function AdminPaymentDialog({ orderId, onClose }: { orderId: string | null; onClose: () => void }) {
  const { data, isLoading, isError } = useAdminVerification(orderId);
  const review = useAdminReviewNote();
  const [note, setNote] = useState("");
  return (
    <Dialog
      open={!!orderId}
      onOpenChange={(o) => {
        if (!o) {
          setNote("");
          onClose();
        }
      }}
    >
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Payment {data?.order_ref ?? ""}</DialogTitle>
          <DialogDescription>
            {data ? `${data.store_name} · seller ${data.seller_name || "—"}` : "Loading…"}
          </DialogDescription>
        </DialogHeader>
        {isLoading ? (
          <div className="grid place-items-center py-10">
            <Loader2 className="size-5 animate-spin text-primary" aria-label="Loading" />
          </div>
        ) : isError || !data ? (
          <p className="py-6 text-center text-sm text-destructive">Couldn't load this payment.</p>
        ) : (
          <>
            <PaymentDetails d={data} />
            <form
              className="space-y-2 border-t border-border pt-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (note.trim().length < 3) return;
                review.mutate(
                  { orderId: data.order_id, note: note.trim() },
                  { onSuccess: () => setNote("") },
                );
              }}
            >
              <Label htmlFor="review-note" className="text-sm">
                Add a review note
              </Label>
              <Textarea
                id="review-note"
                value={note}
                maxLength={ADMIN_REVIEW_NOTE_MAX}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Checked with the seller; screenshot matches"
              />
              <p className="text-[11px] text-muted-foreground">
                Notes are kept in the history (admins and the seller see them). They don't change
                the payment's status.
              </p>
              <Button type="submit" size="sm" disabled={review.isPending || note.trim().length < 3}>
                {review.isPending && <Loader2 className="mr-1 size-4 animate-spin" />}
                Save note
              </Button>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
