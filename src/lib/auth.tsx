import { createContext, useContext, useMemo, type ReactNode } from "react";
import { sendPresenceAway } from "@/lib/chat";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Profile } from "@shared/types";
import { api } from "@/lib/api";
import { authClient } from "@/lib/authClient";

export type BuyerProfile = Profile & { student_id: string | null };

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  /**
   * The Better Auth session id. The account type in use (Buyer, Seller, Admin, Moderator)
   * is kept per session on the server, so caches of it are keyed by this.
   */
  sessionId: string | null;
  profile: BuyerProfile | null;
  loading: boolean;
  refreshProfile: () => Promise<void>;
  /** Re-reads the session cookie; await it after sign-in/sign-up before navigating. */
  refreshSession: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const session = authClient.useSession();
  const queryClient = useQueryClient();
  const rawUser = session.data?.user;
  const user: AuthUser | null = rawUser
    ? {
        id: rawUser.id,
        email: rawUser.email,
        name: rawUser.name,
        emailVerified: rawUser.emailVerified,
      }
    : null;

  const profileQuery = useQuery({
    queryKey: ["profile", user?.id],
    enabled: !!user,
    queryFn: () => api<BuyerProfile>("/me"),
    staleTime: 60_000,
  });

  const sessionId = session.data?.session?.id ?? null;

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      sessionId,
      profile: profileQuery.data ?? null,
      loading: session.isPending,
      refreshProfile: async () => {
        // Profile edits touch the user, the seller account and public store data.
        await Promise.all([queryClient.invalidateQueries(), session.refetch()]);
      },
      refreshSession: async () => {
        await session.refetch();
      },
      signOut: async () => {
        sendPresenceAway();
        await authClient.signOut();
        queryClient.clear();
        await session.refetch();
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user?.id, user?.email, user?.name, sessionId, profileQuery.data, session.isPending],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
