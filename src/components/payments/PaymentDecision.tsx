import { useState } from "react";
import { Loader2 } from "lucide-react";
import {
  REJECTION_REASON_MAX,
  REJECTION_REASON_PRESETS,
  rejectionReasonProblem,
} from "@shared/paymentVerification";
import { WALLET_LABEL, type Wallet } from "@shared/sellerPayments";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatPrice } from "@/lib/format";
import { useDecidePayment } from "@/lib/paymentVerification";
import { cn } from "@/lib/utils";

export interface DecisionTarget {
  orderId: string;
  method: Wallet;
  amount: number;
  trxId: string;
  payerNumber: string | null;
}

/**
 * Verify / Reject for a payment still waiting, each behind its own confirmation.
 * Verifying asks the seller to confirm they found the money; rejecting needs a reason
 * the buyer is shown.
 */
export function PaymentDecisionButtons({
  target,
  onDone,
  size = "default",
}: {
  target: DecisionTarget;
  onDone?: () => void;
  size?: "default" | "sm";
}) {
  const [open, setOpen] = useState<"verify" | "reject" | null>(null);
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button size={size} onClick={() => setOpen("verify")}>
          Verify payment
        </Button>
        <Button size={size} variant="outline" onClick={() => setOpen("reject")}>
          Reject payment
        </Button>
      </div>
      <VerifyDialog
        open={open === "verify"}
        onOpenChange={(o) => setOpen(o ? "verify" : null)}
        target={target}
        onDone={onDone}
      />
      <RejectDialog
        open={open === "reject"}
        onOpenChange={(o) => setOpen(o ? "reject" : null)}
        target={target}
        onDone={onDone}
      />
    </>
  );
}

function VerifyDialog({
  open,
  onOpenChange,
  target,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  target: DecisionTarget;
  onDone: (() => void) | undefined;
}) {
  const decide = useDecidePayment();
  const [checked, setChecked] = useState(false);
  const wallet = WALLET_LABEL[target.method];
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setChecked(false);
        onOpenChange(o);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Verify this payment?</DialogTitle>
          <DialogDescription>
            Only verify if you can see this payment in your own {wallet} account. The buyer is told
            their payment is confirmed, and you can't undo it.
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-lg bg-muted/60 p-3 text-sm">
          <dt className="text-muted-foreground">Amount</dt>
          <dd className="font-semibold tabular-nums">{formatPrice(target.amount)}</dd>
          <dt className="text-muted-foreground">TrxID</dt>
          <dd className="font-semibold tabular-nums">{target.trxId}</dd>
          <dt className="text-muted-foreground">Sent from</dt>
          <dd className="font-semibold tabular-nums">{target.payerNumber ?? "Not given"}</dd>
        </dl>
        <div className="flex items-start gap-2">
          <Checkbox
            id="verify-confirm"
            checked={checked}
            onCheckedChange={(v) => setChecked(v === true)}
          />
          <Label htmlFor="verify-confirm" className="text-sm font-normal leading-snug">
            I found this TrxID in my {wallet} statement and received the full amount.
          </Label>
        </div>
        <p className="text-[11px] text-muted-foreground">
          CampusCart doesn't check wallets or move money: this records your own check.
        </p>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={!checked || decide.isPending}
            onClick={() =>
              decide.mutate(
                { orderId: target.orderId, action: "verify" },
                {
                  onSuccess: () => {
                    onOpenChange(false);
                    onDone?.();
                  },
                },
              )
            }
          >
            {decide.isPending && <Loader2 className="mr-1 size-4 animate-spin" />}
            Yes, verify
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RejectDialog({
  open,
  onOpenChange,
  target,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  target: DecisionTarget;
  onDone: (() => void) | undefined;
}) {
  const decide = useDecidePayment();
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const problem = rejectionReasonProblem(reason);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setReason("");
          setTouched(false);
        }
        onOpenChange(o);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reject this payment?</DialogTitle>
          <DialogDescription>
            The buyer sees your reason and can message you, cancel the order or report a problem.
            This can't be undone.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <p className="text-xs font-medium">Pick a reason or write your own</p>
          <div className="flex flex-wrap gap-1.5">
            {REJECTION_REASON_PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  setReason(p);
                  setTouched(true);
                }}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-left text-xs transition-colors",
                  reason === p
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-border hover:bg-muted",
                )}
              >
                {p}
              </button>
            ))}
          </div>
          <Label htmlFor="reject-reason" className="sr-only">
            Reason for rejecting
          </Label>
          <Textarea
            id="reject-reason"
            value={reason}
            maxLength={REJECTION_REASON_MAX}
            onChange={(e) => setReason(e.target.value)}
            onBlur={() => setTouched(true)}
            placeholder="e.g. No payment with this TrxID reached my account"
            aria-invalid={touched && !!problem}
            aria-describedby="reject-reason-error"
          />
          {touched && problem && (
            <p id="reject-reason-error" role="alert" className="text-xs text-destructive">
              {problem}
            </p>
          )}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={decide.isPending}
            onClick={() => {
              setTouched(true);
              if (problem) return;
              decide.mutate(
                { orderId: target.orderId, action: "reject", reason: reason.trim() },
                {
                  onSuccess: () => {
                    onOpenChange(false);
                    onDone?.();
                  },
                },
              );
            }}
          >
            {decide.isPending && <Loader2 className="mr-1 size-4 animate-spin" />}
            Reject payment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
