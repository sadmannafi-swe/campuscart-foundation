import { ShieldCheck } from "lucide-react";
import { ACCOUNT_ROLE_LABELS } from "@shared/roles";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useReadRoleNotice, useRoleNotices, useSwitchAccount } from "@/lib/roles";

/**
 * Shown once an Admin gives this account the Admin or Moderator role: a direct switch
 * to that account, or dismiss. Stored on the server, so it survives refreshes and
 * devices until read or dismissed, and is never shown twice.
 */
export function RoleNoticePopup() {
  const { data: notices = [] } = useRoleNotices();
  const read = useReadRoleNotice();
  const switcher = useSwitchAccount();
  const notice = notices[0];
  if (!notice || read.isPending) return null;
  const label = ACCOUNT_ROLE_LABELS[notice.role];
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) read.mutate(notice.id);
      }}
    >
      <AlertDialogContent data-testid="role-notice">
        <AlertDialogHeader>
          <span className="mx-auto grid size-12 place-items-center rounded-full bg-primary-soft text-primary sm:mx-0">
            <ShieldCheck className="size-6" aria-hidden="true" />
          </span>
          <AlertDialogTitle>{notice.title}</AlertDialogTitle>
          <AlertDialogDescription>{notice.body}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => read.mutate(notice.id)}>Dismiss</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              read.mutate(notice.id);
              switcher.mutate(notice.role);
            }}
          >
            Switch to {label}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
