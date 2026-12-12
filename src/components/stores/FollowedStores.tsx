import { Link } from "@tanstack/react-router";
import { HeartOff, Package, ShoppingBag, Store as StoreIcon } from "lucide-react";
import { toast } from "sonner";
import type { FollowedStore } from "@shared/types";
import { storeCategoryLabel, universityBySlug } from "@shared/universities";
import { StoreAvatar } from "@/components/seller/SellerShell";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/common/StateBlocks";
import { useAuth } from "@/lib/auth";
import { followersLabel, useFollowedStores, useToggleFollow } from "@/lib/follows";
import { cn } from "@/lib/utils";

const STATUS: Record<FollowedStore["status"], { label: string; tone: string }> = {
  approved: { label: "Open", tone: "bg-success/12 text-success" },
  pending: { label: "Unavailable", tone: "bg-muted text-muted-foreground" },
  rejected: { label: "Unavailable", tone: "bg-muted text-muted-foreground" },
  suspended: { label: "Temporarily closed", tone: "bg-warning/15 text-warning-foreground" },
};

function FollowedStoreCard({ store }: { store: FollowedStore }) {
  const toggle = useToggleFollow(store.id);
  const status = STATUS[store.status];
  const open = store.status === "approved";
  const university = universityBySlug(store.university_slug);
  return (
    <li className="card-surface flex flex-col gap-3 p-4" data-testid="followed-store-card">
      <div className="flex items-start gap-3">
        <StoreAvatar logoPath={store.logo_path} name={store.name} className="size-12" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold">{store.name}</span>
            <span
              className={cn(
                "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                status.tone,
              )}
            >
              {status.label}
            </span>
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {storeCategoryLabel(store)}
            {university ? ` · ${university.short_name}` : ""}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {followersLabel(store.follower_count)}
          </p>
        </div>
      </div>
      {store.description && (
        <p className="line-clamp-2 text-xs text-muted-foreground">{store.description}</p>
      )}
      <dl className="grid grid-cols-2 gap-2 text-xs">
        <div className="flex items-center gap-1.5 rounded-lg bg-muted/50 px-2.5 py-2">
          <Package className="size-3.5 text-muted-foreground" aria-hidden="true" />
          <dt className="sr-only">Active products</dt>
          <dd>
            <span className="font-semibold tabular-nums">{store.active_product_count}</span>{" "}
            {store.active_product_count === 1 ? "product" : "products"}
          </dd>
        </div>
        <div className="flex items-center gap-1.5 rounded-lg bg-muted/50 px-2.5 py-2">
          <ShoppingBag className="size-3.5 text-muted-foreground" aria-hidden="true" />
          <dt className="sr-only">Products you purchased</dt>
          <dd data-testid="purchased-count">
            <span className="font-semibold tabular-nums">{store.purchased_count}</span> bought
          </dd>
        </div>
      </dl>
      <div className="mt-auto flex gap-2">
        {open ? (
          <Button asChild size="sm" className="flex-1">
            <Link to="/stores/$storeSlug" params={{ storeSlug: store.id }}>
              <StoreIcon className="size-4" aria-hidden="true" />
              Visit Store
            </Link>
          </Button>
        ) : (
          <Button size="sm" className="flex-1" disabled>
            Store unavailable
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          disabled={toggle.isPending}
          onClick={() =>
            toggle.mutate(false, {
              onSuccess: () => toast.success(`Unfollowed ${store.name}`),
              onError: () => toast.error("Couldn't unfollow. Try again."),
            })
          }
        >
          <HeartOff className="size-4" aria-hidden="true" />
          Unfollow
        </Button>
      </div>
    </li>
  );
}

/** Stores the signed-in buyer follows, newest first. */
export function FollowedStores() {
  const { user } = useAuth();
  const { data, isLoading, isError, refetch } = useFollowedStores(user?.id);

  if (isLoading)
    return (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-52 rounded-2xl" />
        ))}
      </div>
    );
  if (isError)
    return (
      <ErrorState
        title="Couldn't load followed stores"
        description="Check your connection and try again."
        onRetry={() => void refetch()}
      />
    );
  if (!data || data.length === 0)
    return (
      <EmptyState
        title="You aren't following any stores yet"
        description="Follow a store to find it here quickly."
        action={
          <Button asChild size="sm">
            <Link to="/stores">Browse stores</Link>
          </Button>
        }
      />
    );
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="followed-stores">
      {data.map((s) => (
        <FollowedStoreCard key={s.id} store={s} />
      ))}
    </ul>
  );
}
