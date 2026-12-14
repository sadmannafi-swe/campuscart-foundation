import { useEffect, useRef, useState } from "react";
import { Loader2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

/** How long the popup stays up before it can be closed (from when it first appears). */
export const PLATFORM_FEE_MIN_MS = 10_000;

/**
 * Shown once a seller submits their store information, before the store is created.
 * It can't be dismissed (×, confirm, Escape, outside click) until it has been visible
 * for 10 full seconds since it first appeared in this onboarding flow. Closing it never
 * creates a store; only the confirm button continues to store creation.
 */
export function PlatformFeeDialog({
  open,
  busy,
  onConfirm,
  onClose,
}: {
  open: boolean;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  // When the popup first appeared; reopening it in the same flow doesn't restart the wait.
  const firstShown = useRef<number | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!open) return;
    firstShown.current ??= Date.now();
    const left = PLATFORM_FEE_MIN_MS - (Date.now() - firstShown.current);
    if (left <= 0) {
      setReady(true);
      return;
    }
    setReady(false);
    const t = window.setTimeout(() => setReady(true), left);
    return () => window.clearTimeout(t);
  }, [open]);

  const close = () => {
    if (ready && !busy) onClose();
  };
  const block = (e: Event) => e.preventDefault();

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent
        showClose={false}
        className="max-w-[calc(100vw-2rem)] gap-0 rounded-2xl p-0 sm:max-w-md"
        onPointerDownOutside={block}
        onInteractOutside={block}
        onEscapeKeyDown={(e) => {
          if (!ready || busy) e.preventDefault();
        }}
        data-testid="platform-fee-dialog"
      >
        {ready && (
          <button
            type="button"
            onClick={close}
            disabled={busy}
            className="absolute right-3 top-3 grid size-9 place-items-center rounded-full bg-muted text-foreground transition hover:bg-muted/70 focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
            aria-label="Close"
            data-testid="platform-fee-close"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        )}
        <div className="px-5 pb-5 pt-6 sm:px-6">
          <DialogTitle className="pr-10 text-xl font-semibold">Platform Fee</DialogTitle>
          <DialogDescription asChild>
            <div className="mt-4 space-y-3 text-[15px] leading-relaxed text-foreground">
              <p>জানুয়ারি মাসে কোনো Platform Fee নেই।</p>
              <p>
                ফেব্রুয়ারি থেকে আপনার স্টোরে যত টাকার পণ্য বিক্রি হবে, তার মাত্র{" "}
                <strong className="rounded bg-primary/10 px-1 text-primary">৫%</strong> Platform Fee
                দিতে হবে পরের মাসে।
              </p>
              <p>কোনো বিক্রি না হলে কোনো ফি দিতে হবে না।</p>
              <p className="rounded-xl bg-muted p-3">
                উদাহরণ: <strong>১,০০০ টাকার</strong> পণ্য বিক্রি হলে ফি মাত্র{" "}
                <strong className="text-primary">৫০ টাকা</strong>।
              </p>
            </div>
          </DialogDescription>
          <Button
            type="button"
            className="mt-5 h-11 w-full text-[15px]"
            disabled={!ready || busy}
            onClick={() => ready && !busy && onConfirm()}
            data-testid="platform-fee-confirm"
          >
            {busy && <Loader2 className="mr-2 size-4 animate-spin" />}
            বুঝেছি, স্টোর তৈরি করুন
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
