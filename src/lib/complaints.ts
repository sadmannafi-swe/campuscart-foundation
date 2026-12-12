import { useQuery } from "@tanstack/react-query";
import type { ComplaintStatus, ComplaintTarget, MyComplaint } from "@shared/types";
import { api, apiPost } from "@/lib/api";
import { useAuth } from "@/lib/auth";

/** Labels and colours. Reporters see "Closed" where admins see "Dismissed". */
export const complaintStatusMeta: Record<
  ComplaintStatus,
  { label: string; reporterLabel: string; className: string }
> = {
  open: { label: "Open", reporterLabel: "Received", className: "bg-warning/15 text-warning" },
  in_review: {
    label: "In review",
    reporterLabel: "In review",
    className: "bg-primary/10 text-primary",
  },
  resolved: {
    label: "Resolved",
    reporterLabel: "Resolved",
    className: "bg-accent-soft text-accent",
  },
  dismissed: {
    label: "Dismissed",
    reporterLabel: "Closed",
    className: "bg-muted text-muted-foreground",
  },
};

export const complaintTargetLabel: Record<ComplaintTarget, string> = {
  product: "Product",
  store: "Store",
  order: "Order",
  buyer: "Buyer",
  feedback: "Feedback",
};

export function useMyComplaints() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["my-complaints", user?.id ?? null],
    queryFn: () => api<MyComplaint[]>("/complaints"),
    enabled: !!user,
  });
}

export const fileComplaint = (body: {
  target_type: ComplaintTarget;
  target_id?: string;
  category: string;
  description: string;
}) => apiPost<MyComplaint>("/complaints", body);
