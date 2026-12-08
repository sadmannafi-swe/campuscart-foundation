import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { onConnectionChange } from "@/lib/connection";

const TOAST_ID = "connection";
/** A blip that the automatic retry fixes within this time shows no notice. */
const GRACE_MS = 2500;

/**
 * Says so while CampusCart can't be reached (offline, or a network that drops or blocks
 * the connection) instead of leaving pages loading, offers a retry, and clears itself as
 * soon as a request gets through again. Renders nothing itself: it drives one toast.
 */
export function ConnectionNotice() {
  const queryClient = useQueryClient();

  useEffect(() => {
    let pending: ReturnType<typeof setTimeout> | undefined;
    let shown = false;

    const show = () => {
      clearTimeout(pending);
      pending = undefined;
      shown = true;
      const offline = typeof navigator !== "undefined" && navigator.onLine === false;
      toast.error(offline ? "You're offline" : "Can't reach CampusCart", {
        id: TOAST_ID,
        duration: Infinity,
        description: offline
          ? "Pages will load again when you're back online."
          : "Your connection is dropping or blocking it. We'll keep trying.",
        action: {
          label: "Retry",
          onClick: () => void queryClient.refetchQueries({ type: "active" }),
        },
        onDismiss: () => {
          shown = false;
        },
      });
    };
    const hide = () => {
      clearTimeout(pending);
      pending = undefined;
      if (shown) toast.dismiss(TOAST_ID);
      shown = false;
    };

    const stop = onConnectionChange((reachable) => {
      if (reachable) hide();
      else if (!shown && !pending) pending = setTimeout(show, GRACE_MS);
    });
    // React Query pauses requests while offline and resumes them when back online.
    window.addEventListener("offline", show);
    window.addEventListener("online", hide);
    return () => {
      stop();
      clearTimeout(pending);
      window.removeEventListener("offline", show);
      window.removeEventListener("online", hide);
    };
  }, [queryClient]);

  return null;
}
