import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type {
  AdminPaymentVerificationDetail,
  AdminPaymentVerificationList,
  PaymentVerificationDetail,
  PaymentVerificationList,
  VerificationStatus,
} from "@shared/paymentVerification";
import type { Order } from "@shared/types";
import { api, apiPost } from "@/lib/api";
import { useAuth } from "@/lib/auth";

/** This seller's online payments in one state (with the count of each state). */
export function useSellerVerifications(status: VerificationStatus) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["payment-verifications", user?.id, status],
    enabled: !!user,
    refetchInterval: 30000,
    queryFn: () => api<PaymentVerificationList>(`/seller/payment-verifications?status=${status}`),
  });
}

export function useSellerVerification(orderId: string | null) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["payment-verification", user?.id, orderId],
    enabled: !!user && !!orderId,
    // the screenshot link is signed for an hour
    staleTime: 30 * 60_000,
    queryFn: () =>
      api<PaymentVerificationDetail>(
        `/seller/payment-verifications/${encodeURIComponent(orderId!)}`,
      ),
  });
}

/** Verify, or reject with a reason. The server refuses a payment that was already decided. */
export function useDecidePayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      orderId,
      action,
      reason,
    }: {
      orderId: string;
      action: "verify" | "reject";
      reason?: string;
    }) =>
      apiPost<Order>(`/seller/orders/${encodeURIComponent(orderId)}/payment`, {
        action,
        ...(reason ? { reason } : {}),
      }),
    onSuccess: (o) => {
      toast.success(
        o.payment?.status === "verified"
          ? "Payment verified — the buyer has been told."
          : "Payment rejected — the buyer has been told why.",
      );
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update the payment"),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["payment-verifications"] });
      void qc.invalidateQueries({ queryKey: ["payment-verification"] });
      void qc.invalidateQueries({ queryKey: ["seller-orders"] });
    },
  });
}

export function useAdminVerifications(status: VerificationStatus, q: string) {
  return useQuery({
    queryKey: ["admin-order-payments", status, q],
    refetchInterval: 60000,
    queryFn: () =>
      api<AdminPaymentVerificationList>(
        `/admin/order-payments?status=${status}${q ? `&q=${encodeURIComponent(q)}` : ""}`,
      ),
  });
}

export function useAdminVerification(orderId: string | null) {
  return useQuery({
    queryKey: ["admin-order-payment", orderId],
    enabled: !!orderId,
    staleTime: 30 * 60_000,
    queryFn: () =>
      api<AdminPaymentVerificationDetail>(`/admin/order-payments/${encodeURIComponent(orderId!)}`),
  });
}

export function useAdminReviewNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ orderId, note }: { orderId: string; note: string }) =>
      apiPost<AdminPaymentVerificationDetail>(
        `/admin/order-payments/${encodeURIComponent(orderId)}/review`,
        { note },
      ),
    onSuccess: (d) => {
      qc.setQueryData(["admin-order-payment", d.order_id], d);
      toast.success("Review note added");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not add the note"),
  });
}
