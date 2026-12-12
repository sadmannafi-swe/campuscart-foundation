import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DEFAULT_POPULAR_SEARCHES } from "@shared/popularSearches";
import { api } from "@/lib/api";

/** "Popular right now" terms, edited by admins. Falls back to the defaults offline. */
export function usePopularSearches(enabled = true) {
  const q = useQuery({
    queryKey: ["popular-searches"],
    enabled,
    queryFn: () => api<{ terms: string[] }>("/popular-searches"),
    staleTime: 5 * 60_000,
  });
  return q.data?.terms ?? (q.isError ? DEFAULT_POPULAR_SEARCHES : []);
}

/** Same list plus whether it is still loading (to reserve space and avoid a jump). */
export function usePopularSearchesState() {
  const q = useQuery({
    queryKey: ["popular-searches"],
    queryFn: () => api<{ terms: string[] }>("/popular-searches"),
    staleTime: 5 * 60_000,
  });
  return {
    terms: q.data?.terms ?? (q.isError ? DEFAULT_POPULAR_SEARCHES : []),
    loading: q.isPending,
  };
}

export function useAdminPopularSearches() {
  return useQuery({
    queryKey: ["admin-popular-searches"],
    queryFn: () => api<{ terms: string[] }>("/admin/popular-searches"),
  });
}

export function useSavePopularSearches() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (terms: string[]) =>
      api<{ terms: string[] }>("/admin/popular-searches", { method: "PUT", body: { terms } }),
    onSuccess: (data) => {
      qc.setQueryData(["admin-popular-searches"], data);
      qc.setQueryData(["popular-searches"], data);
    },
  });
}
