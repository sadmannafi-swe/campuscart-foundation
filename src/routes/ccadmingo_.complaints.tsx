import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ExternalLink, Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import {
  COMPLAINT_CATEGORY_LABELS,
  COMPLAINT_GROUP_LABELS,
  COMPLAINT_GROUPS,
  type ComplaintGroup,
  type AdminComplaintDetail,
  type AdminComplaintList,
  type ComplaintAction,
  type ComplaintStatus,
  type ComplaintTarget,
} from "@shared/types";
import { AdminGate } from "@/components/admin/AdminGate";
import { RefundButton } from "@/components/admin/RefundButton";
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
import { api, apiPost } from "@/lib/api";
import { complaintStatusMeta, complaintTargetLabel } from "@/lib/complaints";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/ccadmingo_/complaints")({
  head: () => ({
    meta: [
      { title: "Complaints — CampusCart Admin" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: () => (
    <AdminGate>
      <AdminComplaintsPage />
    </AdminGate>
  ),
});

type StatusTab = ComplaintStatus | "";
type TypeFilter = ComplaintTarget | "";
type GroupTab = ComplaintGroup | "";
const ROLE_LABEL = { buyer: "Buyer", seller: "Seller", user: "User" } as const;

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

const HISTORY_LABELS: Record<ComplaintAction, string> = {
  created: "Filed",
  in_review: "Review started",
  reopened: "Reopened",
  resolved: "Resolved",
  dismissed: "Dismissed",
  note: "Internal note",
};

function Pills<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-full px-3 py-1.5 text-xs font-semibold transition-colors",
            value === o.value
              ? "bg-primary text-primary-foreground"
              : "bg-muted text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function StatusBadge({ status }: { status: ComplaintStatus }) {
  const meta = complaintStatusMeta[status];
  return (
    <span
      className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold", meta.className)}
    >
      {meta.label}
    </span>
  );
}

function AdminComplaintsPage() {
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<StatusTab>("open");
  const [group, setGroup] = useState<GroupTab>("");
  const [type, setType] = useState<TypeFilter>("");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);

  // Search as you type, without a request per keystroke.
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(text.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [text]);

  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (group) params.set("group", group);
  if (type) params.set("type", type);
  if (q) params.set("q", q);
  params.set("page", String(page));
  const { data, isLoading, isError, isFetching } = useQuery({
    queryKey: ["admin-complaints", group, status, type, q, page],
    queryFn: () => api<AdminComplaintList>(`/admin/complaints?${params.toString()}`),
    placeholderData: (prev) => prev,
  });
  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;
  const count = (s: ComplaintStatus) => (data ? ` (${data.counts[s]})` : "");

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:py-8">
        <Link
          to="/ccadmingo"
          className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" /> Admin console
        </Link>
        <h1 className="font-display text-2xl font-semibold">Reports & complaints</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Buyers' reports about products and stores, sellers' reports about buyers, order problems,
          and complaints, recommendations and feedback about CampusCart. Open ones are oldest first.
          The reporter is notified when you start, resolve, dismiss or reopen a report; internal
          notes stay with admins. Nobody reported sees who reported them.
        </p>

        <div className="mt-5 space-y-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Search by product, store or order, or an id"
              aria-label="Search complaints"
              className="pl-9"
              maxLength={100}
            />
          </div>
          <div
            role="tablist"
            aria-label="Report category"
            className="grid grid-cols-2 gap-1.5 sm:grid-cols-4"
            data-testid="complaint-groups"
          >
            {(Object.keys(COMPLAINT_GROUPS) as ComplaintGroup[]).map((g) => (
              <button
                key={g}
                type="button"
                role="tab"
                aria-selected={group === g}
                onClick={() => {
                  setGroup(group === g ? "" : g);
                  setType("");
                  setPage(1);
                }}
                className={cn(
                  "rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors",
                  group === g
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-border bg-surface hover:border-primary/40",
                )}
              >
                {COMPLAINT_GROUP_LABELS[g]}
                <span className="block text-[11px] font-normal text-muted-foreground">
                  {data ? `${data.group_counts[g]} open` : "…"}
                </span>
              </button>
            ))}
          </div>
          <Pills<StatusTab>
            label="Status"
            value={status}
            onChange={(v) => {
              setStatus(v);
              setPage(1);
            }}
            options={[
              { value: "open", label: `Open${count("open")}` },
              { value: "in_review", label: `In review${count("in_review")}` },
              { value: "resolved", label: "Resolved" },
              { value: "dismissed", label: "Dismissed" },
              { value: "", label: "All" },
            ]}
          />
          <Pills<TypeFilter>
            label="About"
            value={type}
            onChange={(v) => {
              setType(v);
              setPage(1);
            }}
            options={[
              { value: "", label: "Everything" },
              ...(group
                ? COMPLAINT_GROUPS[group]
                : (Object.keys(complaintTargetLabel) as ComplaintTarget[])
              ).map((t) => ({ value: t, label: complaintTargetLabel[t] })),
            ]}
          />
        </div>

        {isLoading && (
          <div className="mt-8 grid place-items-center">
            <Loader2 className="size-5 animate-spin text-primary" aria-label="Loading" />
          </div>
        )}
        {isError && (
          <p className="card-surface mt-5 p-6 text-center text-sm text-destructive">
            Couldn't load complaints. Please try again.
          </p>
        )}
        {data && (
          <>
            <p className="mt-5 text-xs text-muted-foreground" aria-live="polite">
              {data.total === 0
                ? "No complaints here."
                : `${data.total.toLocaleString("en-US")} complaint${data.total === 1 ? "" : "s"}`}
              {isFetching && " · updating…"}
            </p>
            <ul className="mt-2 space-y-2">
              {data.complaints.map((c) => (
                <li key={c.id} className="card-surface flex items-start justify-between gap-3 p-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={c.status} />
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {complaintTargetLabel[c.target_type]}
                      </span>
                    </div>
                    <p className="text-sm font-semibold">{COMPLAINT_CATEGORY_LABELS[c.category]}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {c.target_label}
                      {c.store_name && c.target_type !== "store" ? ` · ${c.store_name}` : ""}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      By {c.reporter_name} ({ROLE_LABEL[c.reporter_role]}) ·{" "}
                      {dateTime(c.created_at)}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => setOpenId(c.id)}>
                    Review
                  </Button>
                </li>
              ))}
            </ul>
            {pages > 1 && (
              <nav className="mt-4 flex items-center justify-between" aria-label="Pages">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </Button>
                <span className="text-xs text-muted-foreground">
                  Page {data.page} of {pages}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= pages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </nav>
            )}
          </>
        )}
      </div>
      <ComplaintDialog id={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}

type Mode = "view" | "review" | "resolved" | "dismissed" | "note";

function ComplaintDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<Mode>("view");
  const [note, setNote] = useState("");

  useEffect(() => {
    setMode("view");
    setNote("");
  }, [id]);

  const { data: c, isLoading } = useQuery({
    queryKey: ["admin-complaint", id],
    queryFn: () => api<AdminComplaintDetail>(`/admin/complaints/${id}`),
    enabled: !!id,
  });

  const done = (message: string, next: AdminComplaintDetail) => {
    toast.success(message);
    setMode("view");
    setNote("");
    queryClient.setQueryData(["admin-complaint", id], next);
    void queryClient.invalidateQueries({ queryKey: ["admin-complaints"] });
  };
  const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not update.");

  const move = useMutation({
    mutationFn: (body: { status: "in_review" | "resolved" | "dismissed"; note?: string }) =>
      apiPost<AdminComplaintDetail>(`/admin/complaints/${id}/status`, body),
    onSuccess: (next, body) =>
      done(
        body.status === "in_review"
          ? c?.status === "open"
            ? "Review started. The reporter was notified."
            : "Reopened. The reporter was notified."
          : `Complaint ${body.status}. The reporter was notified.`,
        next,
      ),
    onError: fail,
  });
  const addNote = useMutation({
    mutationFn: () =>
      apiPost<AdminComplaintDetail>(`/admin/complaints/${id}/notes`, { note: note.trim() }),
    onSuccess: (next) => done("Note added.", next),
    onError: fail,
  });
  const busy = move.isPending || addNote.isPending;
  const active = c?.status === "open" || c?.status === "in_review";

  const submit = () => {
    const text = note.trim();
    if (mode === "note") addNote.mutate();
    else if (mode === "review")
      move.mutate({ status: "in_review", ...(text ? { note: text } : {}) });
    else if (mode === "resolved" || mode === "dismissed") move.mutate({ status: mode, note: text });
  };
  const minLength = mode === "resolved" || mode === "dismissed" ? 5 : mode === "note" ? 2 : 0;

  return (
    <Dialog open={!!id} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="pr-6">
            {c ? COMPLAINT_CATEGORY_LABELS[c.category] : "Complaint"}
          </DialogTitle>
          <DialogDescription className="break-words">
            {c ? `${complaintTargetLabel[c.target_type]}: ${c.target_label}` : "Loading…"}
          </DialogDescription>
        </DialogHeader>
        {isLoading || !c ? (
          <div className="grid place-items-center py-8">
            <Loader2 className="size-5 animate-spin text-primary" aria-label="Loading" />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={c.status} />
              <span className="text-xs text-muted-foreground">Filed {dateTime(c.created_at)}</span>
            </div>
            <div className="rounded-xl border p-3">
              <p className="text-xs font-semibold text-muted-foreground">
                What {c.reporter_name} wrote
              </p>
              <p className="mt-1 whitespace-pre-line break-words text-sm">{c.description}</p>
            </div>
            {c.resolution_note && (
              <p className="rounded-lg bg-muted/70 p-3 text-xs">
                <span className="font-semibold">Answer sent to the reporter:</span>{" "}
                {c.resolution_note}
              </p>
            )}
            <dl className="grid grid-cols-2 gap-2 rounded-xl bg-muted/60 p-3 text-xs">
              <Detail
                label="Reporter"
                value={`${c.reporter_name} (${ROLE_LABEL[c.reporter_role]})`}
              />
              {c.subject_name && <Detail label="Reported buyer" value={c.subject_name} />}
              <Detail label="Reporter e-mail" value={c.reporter_email ?? "—"} />
              <Detail label="Store" value={c.store_name ?? "—"} />
              <Detail label="Now" value={c.target_state} />
              <Detail
                label="Other open complaints about it"
                value={String(c.other_open_on_target)}
              />
              <Detail label="Complaints by this reporter" value={String(c.reporter_total)} />
            </dl>
            <TargetLinks c={c} />

            {mode === "view" && (
              <div className="flex flex-wrap gap-2">
                {c.status === "open" && (
                  <Button size="sm" disabled={busy} onClick={() => setMode("review")}>
                    Start review
                  </Button>
                )}
                {active && (
                  <>
                    <Button
                      size="sm"
                      variant={c.status === "open" ? "outline" : "default"}
                      disabled={busy}
                      onClick={() => setMode("resolved")}
                    >
                      Resolve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => setMode("dismissed")}
                    >
                      Dismiss
                    </Button>
                  </>
                )}
                {!active && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => setMode("review")}
                  >
                    Reopen
                  </Button>
                )}
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setMode("note")}>
                  Add internal note
                </Button>
              </div>
            )}

            {mode !== "view" && (
              <form
                className="space-y-3 rounded-xl border p-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  submit();
                }}
              >
                <p className="text-sm font-semibold">
                  {mode === "review"
                    ? c.status === "open"
                      ? "Start the review"
                      : "Reopen this complaint"
                    : mode === "note"
                      ? "Internal note"
                      : mode === "resolved"
                        ? "Resolve this complaint"
                        : "Dismiss this complaint"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {mode === "note"
                    ? "Only admins see this. The reporter isn't notified."
                    : mode === "review"
                      ? "The reporter is told it's being reviewed. The note below is optional and stays internal."
                      : "The reporter gets this message as CampusCart's answer. The seller isn't notified; act on the product or store separately if needed."}
                </p>
                <div className="space-y-1.5">
                  <Label htmlFor="complaint-note">
                    {mode === "resolved" || mode === "dismissed"
                      ? "Message to the reporter"
                      : "Note (internal)"}
                  </Label>
                  <Textarea
                    id="complaint-note"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={1000}
                    rows={3}
                    required={minLength > 0}
                  />
                </div>
                <div className="flex gap-2">
                  <Button type="submit" size="sm" disabled={busy || note.trim().length < minLength}>
                    {busy && <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden="true" />}
                    {mode === "note"
                      ? "Add note"
                      : mode === "review"
                        ? c.status === "open"
                          ? "Start review"
                          : "Reopen"
                        : mode === "resolved"
                          ? "Resolve"
                          : "Dismiss"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setMode("view");
                      setNote("");
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            )}

            <section aria-labelledby="complaint-history">
              <h3 id="complaint-history" className="mb-2 text-sm font-semibold">
                History
              </h3>
              <ol className="space-y-2">
                {[...c.history].reverse().map((h, i) => (
                  <li
                    key={`${h.at}-${i}`}
                    className={cn(
                      "rounded-lg p-2.5 text-xs",
                      h.action === "note" ? "border border-dashed" : "bg-muted/60",
                    )}
                  >
                    <p className="font-semibold">
                      {HISTORY_LABELS[h.action]}{" "}
                      <span className="font-normal text-muted-foreground">
                        by {h.actor_name} · {dateTime(h.at)}
                      </span>
                    </p>
                    {h.note && (
                      <p className="mt-0.5 whitespace-pre-line break-words text-muted-foreground">
                        {h.note}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Where an admin acts on the reported thing itself. */
function TargetLinks({ c }: { c: AdminComplaintDetail }) {
  const linkClass =
    "inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline";
  if (c.target_type === "product")
    return (
      <Link to="/ccadmingo/products" search={{ q: c.target_id }} className={linkClass}>
        Moderate this product <ExternalLink className="size-3" aria-hidden="true" />
      </Link>
    );
  if (c.target_type === "store")
    return (
      <Link
        to="/stores/$storeSlug"
        params={{ storeSlug: c.target_id }}
        target="_blank"
        rel="noopener"
        className={linkClass}
      >
        Open the store page <ExternalLink className="size-3" aria-hidden="true" />
      </Link>
    );
  if (c.target_type === "feedback")
    return <p className="text-xs text-muted-foreground">Feedback about CampusCart — no listing.</p>;
  if (c.target_type === "buyer")
    return (
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span>Order id {c.target_id}.</span>
        {c.subject_user_id && (
          <Link to="/ccadmingo/users" search={{ q: c.subject_user_id }} className={linkClass}>
            Open the buyer's account (ban / warn){" "}
            <ExternalLink className="size-3" aria-hidden="true" />
          </Link>
        )}
      </div>
    );
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <span>Order id {c.target_id}. Once the seller has paid the buyer back, record it here.</span>
      <RefundButton orderId={c.target_id} />
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="break-words font-medium">{value}</dd>
    </div>
  );
}
