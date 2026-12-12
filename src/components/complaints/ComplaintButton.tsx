import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Flag, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_CATEGORY_LABELS,
  type ComplaintCategory,
  type ComplaintTarget,
} from "@shared/types";
import { Button } from "@/components/ui/button";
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
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fileComplaint } from "@/lib/complaints";
import { cn } from "@/lib/utils";

const TEXT: Record<ComplaintTarget, { button: string; title: string }> = {
  product: { button: "Report this product", title: "Report this product" },
  store: { button: "Report this store", title: "Report this store" },
  order: { button: "Report a problem", title: "Report a problem with this order" },
  buyer: { button: "Report buyer", title: "Report this buyer" },
  feedback: { button: "Send feedback", title: "Complaint, recommendation or feedback" },
};
const MIN = 10;
const MAX = 1000;

/**
 * Lets a signed-in buyer file a marketplace complaint about a product, a store or one of
 * their orders. Admins handle it from /admin/complaints; the seller never sees who sent it.
 */
export function ComplaintButton({
  targetType,
  targetId,
  appearance = "link",
  className,
}: {
  targetType: ComplaintTarget;
  /** The product, store or order (not used for feedback). */
  targetId?: string;
  /** "link": small muted text (listing pages); "button": outline button (order cards). */
  appearance?: "link" | "button";
  className?: string;
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const categories = COMPLAINT_CATEGORIES[targetType] as readonly ComplaintCategory[];
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<ComplaintCategory>(categories[0]!);
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  // Set after a successful send; the form is cleared on the next open rather than while the
  // dialog is still fading out. A cancelled draft is kept.
  const [sent, setSent] = useState(false);
  const text = TEXT[targetType];
  const length = description.trim().length;
  const groupName = `complaint-${targetType}-${targetId ?? "site"}`;
  const isFeedback = targetType === "feedback";

  const start = () => {
    if (!user) {
      toast.info("Log in to report a problem.");
      void navigate({ to: "/auth", search: { mode: "login" } });
      return;
    }
    if (sent) {
      setDescription("");
      setCategory(categories[0]!);
      setSent(false);
    }
    setOpen(true);
  };
  const viewMine = { label: "View", onClick: () => void navigate({ to: "/complaints" }) };

  const submit = async () => {
    setBusy(true);
    try {
      await fileComplaint({
        target_type: targetType,
        ...(targetId && !isFeedback ? { target_id: targetId } : {}),
        category,
        description: description.trim(),
      });
      toast.success(
        isFeedback
          ? "Thanks — CampusCart received your message."
          : "Report sent. We'll update you in your notifications.",
        {
          action: viewMine,
        },
      );
      setOpen(false);
      setSent(true);
      void queryClient.invalidateQueries({ queryKey: ["my-complaints"] });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        toast.info(err.message, { action: viewMine });
        setOpen(false);
      } else toast.error(err instanceof Error ? err.message : "Could not send the complaint.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {appearance === "link" ? (
        <button
          type="button"
          onClick={start}
          className={cn(
            "-my-1 inline-flex cursor-pointer items-center gap-1.5 py-1 text-xs text-muted-foreground transition-colors hover:text-destructive",
            className,
          )}
        >
          <Flag className="size-3.5" aria-hidden="true" />
          {text.button}
        </button>
      ) : (
        <Button size="sm" variant="outline" onClick={start} className={className}>
          <Flag className="size-3.5" aria-hidden="true" />
          {text.button}
        </Button>
      )}
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{text.title}</DialogTitle>
            <DialogDescription>
              {isFeedback
                ? "Tell CampusCart what's wrong or what would make it better. Staff read every message."
                : targetType === "buyer"
                  ? "CampusCart staff review every report. The buyer isn't told who reported them."
                  : "CampusCart staff review every complaint and send you updates. Nobody you report is told who reported them."}
            </DialogDescription>
          </DialogHeader>
          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-medium">
              {isFeedback ? "What is it about?" : "What's wrong?"}
            </legend>
            {categories.map((c) => (
              <label
                key={c}
                className={cn(
                  "flex cursor-pointer items-center gap-2.5 rounded-[10px] border px-3 py-2 text-sm transition-colors",
                  category === c
                    ? "border-foreground/30 bg-muted"
                    : "border-border hover:bg-muted/60",
                )}
              >
                <input
                  type="radio"
                  name={groupName}
                  value={c}
                  checked={category === c}
                  onChange={() => setCategory(c)}
                  className="accent-[var(--color-ink)]"
                />
                {COMPLAINT_CATEGORY_LABELS[c]}
              </label>
            ))}
          </fieldset>
          <div className="space-y-1.5">
            <Label htmlFor={`${groupName}-details`}>Tell us what happened</Label>
            <Textarea
              id={`${groupName}-details`}
              rows={4}
              maxLength={MAX}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              aria-describedby={`${groupName}-hint`}
            />
            <p id={`${groupName}-hint`} className="text-[11px] text-muted-foreground">
              {length < MIN
                ? `At least ${MIN} characters. Include dates, amounts and what you expected.`
                : `${length}/${MAX}`}
            </p>
          </div>
          <DialogFooter>
            <Button variant="ghost" disabled={busy} onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant={isFeedback ? "default" : "destructive"}
              disabled={busy || length < MIN}
              onClick={submit}
            >
              {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
              {isFeedback ? "Send" : "Send report"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
