import { useState } from "react";
import { Check, ChevronDown, Loader2, RefreshCw } from "lucide-react";
import { ACCOUNT_ROLE_LABELS } from "@shared/roles";
import { useAccountRoles, useSwitchAccount } from "@/lib/roles";
import { cn } from "@/lib/utils";

/**
 * "Switch Account" for an identity with more than one account type (Buyer, Seller,
 * Admin, Moderator). Hidden for everyone else. Lists only the types the server says
 * this account has; the switch itself is checked by the server again.
 */
export function SwitchAccount({ className }: { className?: string }) {
  const { data } = useAccountRoles();
  const switcher = useSwitchAccount();
  const [open, setOpen] = useState(false);
  if (!data || data.roles.length < 2) return null;
  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors hover:bg-muted"
      >
        <span className="grid size-8 place-items-center rounded-[10px] bg-primary-soft text-primary">
          <RefreshCw className="size-4" aria-hidden="true" />
        </span>
        <span className="flex-1">
          Switch Account
          <span className="block text-xs font-normal text-muted-foreground">
            Using: {ACCOUNT_ROLE_LABELS[data.active]}
          </span>
        </span>
        <ChevronDown
          className={cn("size-4 transition-transform", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>
      {open && (
        <ul className="ml-11 mt-1 space-y-1" aria-label="Account types">
          {data.roles.map((r) => (
            <li key={r}>
              <button
                type="button"
                disabled={switcher.isPending || r === data.active}
                aria-current={r === data.active ? "true" : undefined}
                onClick={() => switcher.mutate(r)}
                className={cn(
                  "flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm transition-colors",
                  r === data.active
                    ? "bg-primary-soft font-semibold text-primary"
                    : "hover:bg-muted disabled:opacity-60",
                )}
              >
                {ACCOUNT_ROLE_LABELS[r]}
                {r === data.active ? (
                  <Check className="size-4" aria-label="In use" />
                ) : switcher.isPending && switcher.variables === r ? (
                  <Loader2 className="size-4 animate-spin" aria-label="Switching" />
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
