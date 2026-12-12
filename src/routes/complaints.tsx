import { createFileRoute, Link } from "@tanstack/react-router";
import { Flag, Loader2 } from "lucide-react";
import { COMPLAINT_CATEGORY_LABELS, type MyComplaint } from "@shared/types";
import { SiteLayout } from "@/components/layout/SiteLayout";
import { BackButton } from "@/components/common/BackButton";
import { EmptyState } from "@/components/common/StateBlocks";
import { Button } from "@/components/ui/button";
import { ComplaintButton } from "@/components/complaints/ComplaintButton";
import { useAuth } from "@/lib/auth";
import { complaintStatusMeta, complaintTargetLabel, useMyComplaints } from "@/lib/complaints";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/complaints")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Reports & feedback — DIU CampusCart" },
      { name: "description", content: "Problems you've reported to CampusCart." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ComplaintsPage,
});

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

function ComplaintsPage() {
  const { user, loading } = useAuth();
  const { data: complaints = [], isLoading, isError } = useMyComplaints();

  return (
    <SiteLayout>
      <div className="container-page max-w-3xl py-6">
        <BackButton className="mb-3" />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-2xl font-semibold">Reports & feedback</h1>
          {user && <ComplaintButton targetType="feedback" appearance="button" />}
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Problems you've reported about products, stores, orders and buyers, and the complaints,
          recommendations and feedback you've sent CampusCart. Staff review each one, and you get a
          notification when its status changes.
        </p>

        {loading || (user && isLoading) ? (
          <div className="mt-10 grid place-items-center">
            <Loader2 className="size-6 animate-spin text-primary" aria-label="Loading" />
          </div>
        ) : !user ? (
          <div className="card-surface mt-6 p-8 text-center">
            <p className="font-semibold">Log in to see your complaints</p>
            <Button asChild size="sm" className="mt-4">
              <Link to="/auth" search={{ mode: "login" }}>
                Log in
              </Link>
            </Button>
          </div>
        ) : isError ? (
          <p className="card-surface mt-6 p-6 text-center text-sm text-destructive">
            Couldn't load your complaints. Please try again.
          </p>
        ) : complaints.length === 0 ? (
          <EmptyState
            className="mt-6"
            icon={<Flag className="size-8 text-primary" aria-hidden="true" />}
            title="No complaints"
            description="To report a problem, use “Report this product” or “Report this store” on its page, or “Report a problem” on one of your orders."
          />
        ) : (
          <ul className="mt-5 space-y-3">
            {complaints.map((c) => (
              <ComplaintCard key={c.id} c={c} />
            ))}
          </ul>
        )}
      </div>
    </SiteLayout>
  );
}

function Subject({ c }: { c: MyComplaint }) {
  if (c.target_type === "store")
    return (
      <Link
        to="/stores/$storeSlug"
        params={{ storeSlug: c.target_id }}
        className="hover:text-primary hover:underline"
      >
        {c.target_label}
      </Link>
    );
  if (c.target_type === "buyer")
    return (
      <Link to="/sell/dashboard/orders" className="hover:text-primary hover:underline">
        {c.target_label}
      </Link>
    );
  if (c.target_type === "order")
    return (
      <Link
        to="/orders"
        search={{ order: c.target_id }}
        className="hover:text-primary hover:underline"
      >
        {c.target_label}
      </Link>
    );
  return <>{c.target_label}</>;
}

function ComplaintCard({ c }: { c: MyComplaint }) {
  const meta = complaintStatusMeta[c.status];
  return (
    <li className="card-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {complaintTargetLabel[c.target_type]} · {COMPLAINT_CATEGORY_LABELS[c.category]}
          </p>
          <p className="mt-0.5 break-words text-sm font-semibold">
            <Subject c={c} />
          </p>
        </div>
        <span
          className={cn("shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold", meta.className)}
        >
          {meta.reporterLabel}
        </span>
      </div>
      <p className="mt-2 whitespace-pre-line break-words text-sm text-muted-foreground">
        {c.description}
      </p>
      {c.resolution_note && (
        <div className="mt-3 rounded-lg bg-muted/70 p-3 text-sm">
          <p className="text-xs font-semibold">CampusCart's answer</p>
          <p className="mt-0.5 whitespace-pre-line break-words">{c.resolution_note}</p>
        </div>
      )}
      <ol className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        {c.timeline.map((t, i) => (
          <li key={`${t.status}-${i}`}>
            <span className="font-semibold text-foreground">
              {complaintStatusMeta[t.status].reporterLabel}
            </span>{" "}
            {when(t.at)}
          </li>
        ))}
      </ol>
    </li>
  );
}
