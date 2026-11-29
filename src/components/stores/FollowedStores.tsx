import { Link } from "@tanstack/react-router";
import { Store as StoreIcon } from "lucide-react";
import { StoreAvatar } from "@/components/seller/SellerShell";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/lib/auth";
import { followersLabel, useFollowedStores } from "@/lib/follows";

/** Stores the signed-in buyer follows, newest first; each opens the store page. */
export function FollowedStores() {
  const { user } = useAuth();
  const { data, isLoading, isError } = useFollowedStores(user?.id);

  return (
    <div className="card-surface p-4" data-testid="followed-stores">
      <p className="text-xs font-semibold text-muted-foreground">
        Followed stores{data && data.length > 0 ? ` (${data.length})` : ""}
      </p>
      {isLoading ? (
        <div className="mt-3 space-y-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : isError ? (
        <p className="mt-3 text-sm text-muted-foreground">Couldn't load followed stores.</p>
      ) : !data || data.length === 0 ? (
        <div className="mt-3 text-sm text-muted-foreground">
          You aren't following any stores yet.{" "}
          <Link to="/stores" className="font-semibold text-primary hover:underline">
            Browse stores
          </Link>
        </div>
      ) : (
        <ul className="mt-3 space-y-1">
          {data.map((s) => (
            <li key={s.id}>
              <Link
                to="/stores/$storeSlug"
                params={{ storeSlug: s.id }}
                className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-muted"
              >
                <StoreAvatar logoPath={s.logo_path} name={s.name} className="size-8" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{s.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {followersLabel(s.follower_count)}
                  </span>
                </span>
                <StoreIcon className="size-4 text-muted-foreground" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
