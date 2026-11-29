import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { FollowedStore, StoreFollowStatus } from "@shared/types";
import { api, apiDelete, apiPost } from "@/lib/api";
import { useAuth } from "@/lib/auth";

/** Follower count and whether the signed-in user follows the store. */
export function useStoreFollow(storeId: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["store-follow", storeId, user?.id ?? null],
    queryFn: () => api<StoreFollowStatus>(`/follows/stores/${storeId}`),
  });
}

/** Follow / unfollow with an instant (optimistic) update that rolls back on error. */
export function useToggleFollow(storeId: string) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const key = ["store-follow", storeId, user?.id ?? null];
  return useMutation({
    mutationFn: (follow: boolean) =>
      follow
        ? apiPost<StoreFollowStatus>(`/follows/stores/${storeId}`)
        : apiDelete<StoreFollowStatus>(`/follows/stores/${storeId}`),
    onMutate: async (follow) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<StoreFollowStatus>(key);
      if (prev)
        qc.setQueryData<StoreFollowStatus>(key, {
          ...prev,
          following: follow,
          follower_count: Math.max(0, prev.follower_count + (follow ? 1 : -1)),
        });
      return { prev };
    },
    onError: (_e, _f, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
    },
    onSuccess: (fresh) => {
      qc.setQueryData(key, fresh); // the server's exact count
      void qc.invalidateQueries({ queryKey: ["followed-stores"] });
    },
  });
}

export function useFollowedStores(userId: string | undefined) {
  return useQuery({
    queryKey: ["followed-stores", userId],
    enabled: !!userId,
    queryFn: () => api<FollowedStore[]>("/follows"),
  });
}

export const followersLabel = (n: number) => `${n} follower${n === 1 ? "" : "s"}`;

/** The signed-in seller's own follower count (real follow records). */
export function useSellerFollowers(storeId: string | undefined) {
  return useQuery({
    queryKey: ["seller-followers", storeId],
    enabled: !!storeId,
    queryFn: () => api<{ follower_count: number }>("/seller/followers"),
  });
}
