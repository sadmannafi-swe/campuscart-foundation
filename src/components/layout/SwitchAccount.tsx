import { useId, useRef, useState } from "react";
import { useIsMutating } from "@tanstack/react-query";
import { Check, ChevronDown, Loader2, RefreshCw } from "lucide-react";
import { ACCOUNT_ROLE_LABELS, type AccountRole } from "@shared/roles";
import { useAccountRoles, useAccountSync, useSwitchAccount } from "@/lib/roles";
import { cn } from "@/lib/utils";

/**
 * "Switch Account" for an identity with more than one account type (Buyer, Seller,
 * Admin, Moderator). Hidden for everyone else. Lists only the types the server says
 * this account has; the switch itself is checked by the server again.
 */
export function SwitchAccount({ className }: { className?: string }) {
  const { data } = useAccountRoles();
  const switcher = useSwitchAccount();
  // Any switch in progress, including a dashboard taking its account type: one at a time.
  const busy = useIsMutating({ mutationKey: ["switch-account"] }) > 0;
  const [open, setOpen] = useState(false);
  const listId = useId();
  // Clicks land before React re-renders the disabled state: a double click must
  // still send one switch.
  const clicking = useRef(false);
  if (!data || data.roles.length < 2) return null;
  const target = switcher.isPending ? switcher.variables : null;
  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors hover:bg-muted"
      >
        <span className="grid size-8 place-items-center rounded-[10px] bg-primary-soft text-primary">
          <RefreshCw
            className={cn("size-4 transition-transform duration-500", busy && "animate-spin")}
            aria-hidden="true"
          />
        </span>
        <span className="flex-1">
          Switch Account
          <span className="block text-xs font-normal text-muted-foreground" aria-live="polite">
            {busy && target ? (
              <>Switching to {ACCOUNT_ROLE_LABELS[target]}…</>
            ) : (
              <>
                Using:{" "}
                <span
                  key={data.active}
                  className="inline-block font-semibold text-foreground animate-in fade-in-0 slide-in-from-bottom-1 duration-300"
                >
                  {ACCOUNT_ROLE_LABELS[data.active]}
                </span>
              </>
            )}
          </span>
        </span>
        <ChevronDown
          className={cn(
            "size-4 transition-transform duration-300 ease-[var(--ease-bloom)]",
            open && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>
      {/* Height animates through the grid row (0fr to 1fr); closed, the list is inert. */}
      <div
        id={listId}
        inert={!open}
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-300 ease-[var(--ease-bloom)] motion-reduce:transition-none",
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
        )}
      >
        <ul className="ml-11 min-h-0 space-y-1 overflow-hidden pt-1" aria-label="Account types">
          {data.roles.map((r) => {
            const active = r === data.active;
            const pending = target === r;
            return (
              <li key={r}>
                <button
                  type="button"
                  disabled={busy || active}
                  aria-current={active ? "true" : undefined}
                  aria-busy={pending || undefined}
                  onClick={() => {
                    if (busy || active || clicking.current) return;
                    clicking.current = true;
                    switcher.mutate(r, {
                      onSettled: () => {
                        clicking.current = false;
                      },
                    });
                  }}
                  className={cn(
                    "relative flex w-full items-center justify-between overflow-hidden rounded-lg px-3 py-2 text-sm transition-[background-color,color,opacity,transform] duration-200 active:scale-[0.98]",
                    active
                      ? "bg-primary-soft font-semibold text-primary"
                      : pending
                        ? "bg-muted font-medium"
                        : "cursor-pointer hover:bg-muted disabled:cursor-default disabled:opacity-60",
                  )}
                >
                  {pending && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-0 left-0 w-full origin-left animate-[account-progress_1.2s_ease-out_forwards] bg-primary/10"
                    />
                  )}
                  <span className="relative">{ACCOUNT_ROLE_LABELS[r]}</span>
                  {active ? (
                    <Check
                      className="relative size-4 animate-in zoom-in-50 duration-200"
                      aria-label="In use"
                    />
                  ) : pending ? (
                    <Loader2 className="relative size-4 animate-spin" aria-label="Switching" />
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/**
 * Shown for the moment a dashboard takes the session to its account type (a single
 * request): a calm, centred notice instead of a dashboard labelled with the wrong type.
 */
export function AccountSwitching({ role }: { role: AccountRole }) {
  return (
    <div className="grid min-h-screen place-items-center bg-background px-4" role="status">
      <div className="flex animate-in fade-in-0 zoom-in-95 items-center gap-3 rounded-2xl border border-border bg-surface px-5 py-4 shadow-sm duration-300">
        <span className="relative grid size-10 place-items-center rounded-full bg-primary-soft text-primary">
          <RefreshCw className="size-5 animate-spin [animation-duration:1.2s]" aria-hidden="true" />
        </span>
        <div>
          <p className="text-sm font-semibold">Opening your {ACCOUNT_ROLE_LABELS[role]} account</p>
          <p className="text-xs text-muted-foreground">One moment…</p>
        </div>
      </div>
    </div>
  );
}

/** Mounted once: this tab follows account-type switches made in other tabs. */
export function AccountSync() {
  useAccountSync();
  return null;
}
