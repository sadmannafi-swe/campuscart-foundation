import { createContext, useContext, useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { ACCOUNT_ROLE_LABELS, ROLE_HOME, type AccountRole, type AccountRoles } from "@shared/roles";
import type { RoleNotice, StaffRole } from "@shared/roles";
import { api, apiPost } from "@/lib/api";
import { useAuth } from "@/lib/auth";

/*
 * The account type in use (Buyer, Seller, Admin, Moderator) has one source of truth: the
 * server, which keeps it per sign-in session (session_roles). Nothing here decides it or
 * stores it in the browser; these hooks only read it, ask the server to change it, and
 * keep every open tab and every cached, role-specific answer in step with it.
 */

const ROLES_KEY = "account-roles";
/** Other tabs of this browser hear about a switch at once (same session cookie). */
const CHANNEL = "campuscart-account";

/** The account types this identity has and the one in use (the server decides both). */
export function useAccountRoles() {
  const { user, sessionId } = useAuth();
  return useQuery({
    // Per session, not per user: a new sign-in never shows the previous session's choice.
    queryKey: [ROLES_KEY, user?.id, sessionId],
    enabled: !!user && !!sessionId,
    staleTime: 30 * 1000,
    // Back on this tab: check, in case another device or tab changed it.
    refetchOnWindowFocus: "always",
    queryFn: () => api<AccountRoles>("/account/roles"),
  });
}

/**
 * After the account type changed: every cached answer that depends on it is refreshed
 * (dashboards, notifications, orders, admin access), so nothing from the previous type
 * stays on screen.
 */
function refreshRoleData(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== ROLES_KEY });
}

function announceSwitch() {
  try {
    const ch = new BroadcastChannel(CHANNEL);
    ch.postMessage("switched");
    ch.close();
  } catch {
    /* old browsers: other tabs catch up when focused */
  }
}

/** Keeps this tab in step when another tab switches account type. Mounted once (root). */
export function useAccountSync() {
  const queryClient = useQueryClient();
  useEffect(() => {
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel(CHANNEL);
      ch.onmessage = () => {
        void queryClient.invalidateQueries({ queryKey: [ROLES_KEY] });
        refreshRoleData(queryClient);
      };
    } catch {
      /* not supported */
    }
    return () => ch?.close();
  }, [queryClient]);
}

/** The server's answer to a switch: shown at once, and older in-flight reads can't undo it. */
function useApplySwitch() {
  const queryClient = useQueryClient();
  return {
    // A roles read that started before the switch must not land after it and put the
    // old type back (the "Switch does nothing" bug).
    before: () => queryClient.cancelQueries({ queryKey: [ROLES_KEY] }),
    after: (data: AccountRoles) => {
      queryClient.setQueriesData({ queryKey: [ROLES_KEY] }, data);
      refreshRoleData(queryClient);
      announceSwitch();
    },
  };
}

/**
 * Switches the session to another of the account's types, without signing in again.
 * The server refuses a type the account doesn't have; every protected API checks the
 * account's role itself, so nothing here grants access.
 */
export function useSwitchAccount() {
  const navigate = useNavigate();
  const apply = useApplySwitch();
  return useMutation({
    mutationKey: ["switch-account"],
    onMutate: apply.before,
    mutationFn: (role: AccountRole) => apiPost<AccountRoles>("/account/switch", { role }),
    onSuccess: (data, role) => {
      apply.after(data);
      toast.success(`Switched to your ${ACCOUNT_ROLE_LABELS[role]} account`);
      void navigate({ to: ROLE_HOME[role] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not switch account."),
  });
}

/**
 * A dashboard (Seller, or the Admin/Moderator console) and the session's account type
 * agree, always:
 * - Opening the dashboard (a link, a bookmark, the browser restoring its tabs, signing
 *   in through Seller login) switches the session to that type on the server, if the
 *   account has it, before the dashboard shows. It never shows "Using: Buyer" over a
 *   seller dashboard.
 * - If the type changes while the dashboard is open (another tab, another device), this
 *   tab follows the session to that type's home.
 * `required` null: nothing to check (e.g. still loading which staff role it is).
 * Returns whether the dashboard may show.
 */
export function useDashboardRole(required: AccountRole | null): boolean {
  const { data } = useAccountRoles();
  const navigate = useNavigate();
  const apply = useApplySwitch();
  const entered = useRef(false);
  const sync = useMutation({
    mutationKey: ["switch-account"],
    onMutate: apply.before,
    mutationFn: (role: AccountRole) => apiPost<AccountRoles>("/account/switch", { role }),
    onSuccess: apply.after,
    onError: (e) =>
      toast.error(e instanceof Error ? e.message : "Could not open this account type."),
  });

  const has = !!required && !!data?.roles.includes(required);
  const mismatch = has && data!.active !== required;

  useEffect(() => {
    if (!data || !required || !has) return;
    if (!entered.current) {
      // Entering: the session takes this dashboard's type.
      entered.current = true;
      if (mismatch) sync.mutate(required);
      return;
    }
    // Already here and the session moved elsewhere: follow it.
    if (mismatch && !sync.isPending) void navigate({ to: ROLE_HOME[data.active] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, required, has, mismatch]);

  // An account without this type: the page's own checks decide (and the API refuses).
  if (!required || !data || !has) return true;
  // A failed switch (offline): the page's own server checks still decide what it shows.
  if (sync.isError) return true;
  return !mismatch && !sync.isPending;
}

/** The signed-in staff member's role inside the admin console (set by AdminGate). */
export const StaffRoleContext = createContext<StaffRole>("admin");
export const useStaffRole = () => useContext(StaffRoleContext);

/** The "You are now an Admin/Moderator" popup notice (until read or dismissed). */
export function useRoleNotices() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["role-notices", user?.id],
    enabled: !!user,
    staleTime: 60 * 1000,
    queryFn: () => api<RoleNotice[]>("/account/role-notices"),
  });
}

export function useReadRoleNotice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiPost(`/account/role-notices/${encodeURIComponent(id)}/read`),
    // hide it at once, so it never flashes back while the list is refetched
    onMutate: (id: string) => {
      queryClient.setQueriesData<RoleNotice[]>({ queryKey: ["role-notices"] }, (old) =>
        old?.filter((n) => n.id !== id),
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["role-notices"] }),
  });
}

/** A seller-only account creates its Buyer profile (only on this explicit action). */
export function useCreateBuyerProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiPost<AccountRoles>("/account/buyer-profile"),
    onSuccess: (data) => {
      queryClient.setQueriesData({ queryKey: ["account-roles"] }, data);
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
      toast.success("Buyer profile created");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not create it."),
  });
}
