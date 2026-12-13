import { createContext, useContext } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { ACCOUNT_ROLE_LABELS, ROLE_HOME, type AccountRole, type AccountRoles } from "@shared/roles";
import type { StaffRole } from "@shared/roles";
import { api, apiPost } from "@/lib/api";
import { useAuth } from "@/lib/auth";

/** The account types this identity has and the one in use (the server decides both). */
export function useAccountRoles() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["account-roles", user?.id],
    enabled: !!user,
    staleTime: 60 * 1000,
    queryFn: () => api<AccountRoles>("/account/roles"),
  });
}

/**
 * Switches the session to another of the account's types, without signing in again.
 * The server refuses a type the account doesn't have; every protected API checks the
 * account's role itself, so nothing here grants access.
 */
export function useSwitchAccount() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: (role: AccountRole) => apiPost<AccountRoles>("/account/switch", { role }),
    onSuccess: (data, role) => {
      queryClient.setQueriesData({ queryKey: ["account-roles"] }, data);
      void queryClient.invalidateQueries({ queryKey: ["admin-access"] });
      toast.success(`Switched to your ${ACCOUNT_ROLE_LABELS[role]} account`);
      void navigate({ to: ROLE_HOME[role] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not switch account."),
  });
}

/** The signed-in staff member's role inside the admin console (set by AdminGate). */
export const StaffRoleContext = createContext<StaffRole>("admin");
export const useStaffRole = () => useContext(StaffRoleContext);
