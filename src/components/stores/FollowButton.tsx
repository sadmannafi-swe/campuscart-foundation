import { useNavigate } from "@tanstack/react-router";
import { Check, Loader2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { followersLabel, useStoreFollow, useToggleFollow } from "@/lib/follows";
import { cn } from "@/lib/utils";

/** Follow / Following for a store, with its live follower count. */
export function FollowButton({ storeId }: { storeId: string }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data, isLoading } = useStoreFollow(storeId);
  const toggle = useToggleFollow(storeId);
  const following = !!data?.following;

  const onClick = () => {
    if (!user) {
      toast.info("Log in to follow stores.");
      void navigate({ to: "/auth", search: { mode: "login" } });
      return;
    }
    toggle.mutate(!following, {
      onSuccess: (s) => toast.success(s.following ? "You're following this store." : "Unfollowed."),
      onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update follow."),
    });
  };

  return (
    <div className="flex items-center gap-3">
      {data && !data.can_follow ? (
        <Button variant="secondary" disabled>
          Your store
        </Button>
      ) : (
        <Button
          onClick={onClick}
          disabled={isLoading || toggle.isPending}
          variant={following ? "outline" : "default"}
          aria-pressed={following}
          className={cn(
            "group min-w-32",
            following && "hover:border-destructive/50 hover:text-destructive",
          )}
        >
          {toggle.isPending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : following ? (
            <Check className="size-4" aria-hidden="true" />
          ) : (
            <UserPlus className="size-4" aria-hidden="true" />
          )}
          {following ? (
            <>
              <span className="group-hover:hidden">Following</span>
              <span className="hidden group-hover:inline">Unfollow</span>
            </>
          ) : (
            "Follow store"
          )}
        </Button>
      )}
      {data && (
        <span className="text-sm text-muted-foreground" aria-live="polite">
          {followersLabel(data.follower_count)}
        </span>
      )}
    </div>
  );
}
