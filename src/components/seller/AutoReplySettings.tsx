import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { AUTO_REPLY_MAX, type AutoReplySettings as Settings } from "@shared/sellerPayments";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";

type Saved = Settings & { default_message: string };

/**
 * Seller Dashboard → Messages: an automatic first reply to new buyer conversations.
 * Off by default; saved on the seller's own store.
 */
export function AutoReplySettings() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["seller-auto-reply"],
    queryFn: () => api<Saved>("/seller/auto-reply"),
  });
  const [enabled, setEnabled] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!data) return;
    setEnabled(data.enabled);
    setMessage(data.message);
  }, [data]);

  const save = useMutation({
    mutationFn: (s: Settings) => api<Saved>("/seller/auto-reply", { method: "PUT", body: s }),
    onSuccess: (s) => {
      qc.setQueryData(["seller-auto-reply"], s);
      toast.success(s.enabled ? "Auto-reply is on" : "Auto-reply is off");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save auto-reply"),
  });

  const dirty = !!data && (enabled !== data.enabled || message !== data.message);
  const preview = message.replaceAll("{buyer_name}", "Nadia");

  return (
    <section className="card-surface mb-4 p-4" aria-labelledby="ar-h" data-testid="auto-reply">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
            <Bot className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 id="ar-h" className="text-sm font-semibold">
              Auto-Reply
            </h2>
            <p className="text-xs text-muted-foreground">
              Sent once when a buyer starts a new conversation with your store.
            </p>
          </div>
        </div>
        <Switch
          aria-label="Auto-reply"
          checked={enabled}
          disabled={isLoading}
          onCheckedChange={(on) => {
            setEnabled(on);
            // Toggling saves immediately with the current text.
            if (message.trim()) save.mutate({ enabled: on, message });
          }}
        />
      </div>

      <div className="mt-4 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="ar-message">Auto-reply message</Label>
          {data && message !== data.default_message && (
            <button
              type="button"
              onClick={() => setMessage(data.default_message)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
            >
              <RotateCcw className="size-3" aria-hidden="true" />
              Use default
            </button>
          )}
        </div>
        <Textarea
          id="ar-message"
          rows={6}
          value={message}
          maxLength={AUTO_REPLY_MAX}
          disabled={isLoading}
          onChange={(e) => setMessage(e.target.value)}
        />
        <div className="flex justify-between gap-2 text-[11px] text-muted-foreground">
          <span>
            <code className="rounded bg-muted px-1">{"{buyer_name}"}</code> becomes the buyer's
            name.
          </span>
          <span>
            {message.length}/{AUTO_REPLY_MAX}
          </span>
        </div>
      </div>

      {message.trim() && (
        <div className="mt-3 rounded-xl bg-muted/50 p-3">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            Preview · Auto-reply
          </p>
          <p className="whitespace-pre-line text-sm">{preview}</p>
        </div>
      )}

      <div className="mt-3 flex items-center gap-3">
        <Button
          type="button"
          size="sm"
          disabled={!dirty || !message.trim() || save.isPending}
          onClick={() => save.mutate({ enabled, message })}
        >
          {save.isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          Save auto-reply
        </Button>
        <span className="text-xs text-muted-foreground" aria-live="polite">
          {data ? (data.enabled ? "On" : "Off") : ""}
        </span>
      </div>
    </section>
  );
}
