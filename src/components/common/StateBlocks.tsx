import type { ReactNode } from "react";
import { AlertTriangle, PackageSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function EmptyState({
  title,
  description,
  action,
  icon,
  className,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "card-surface flex flex-col items-center justify-center gap-3 px-6 py-14 text-center",
        className,
      )}
    >
      <span className="grid size-12 place-items-center rounded-full bg-bloom-soft text-bloom-ink">
        {icon ?? <PackageSearch className="size-6" aria-hidden="true" />}
      </span>
      <h3 className="text-base font-semibold">{title}</h3>
      {description && <p className="max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action}
    </div>
  );
}

export function ErrorState({
  title = "Something went wrong",
  description = "We couldn't load this section. Please try again.",
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  return (
    <EmptyState
      icon={<AlertTriangle className="size-6" aria-hidden="true" />}
      title={title}
      description={description}
      action={
        onRetry ? (
          <Button variant="outline" onClick={onRetry}>
            Try again
          </Button>
        ) : undefined
      }
    />
  );
}

export function ProductCardSkeleton() {
  return (
    <div className="card-surface overflow-hidden">
      <Skeleton className="aspect-4/3 w-full rounded-none" />
      <div className="space-y-2 p-4">
        <Skeleton className="h-3 w-1/3" />
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-5 w-1/2" />
      </div>
    </div>
  );
}

/** Columns of ProductGrid at each breakpoint: card i is shown only where i fits in a row. */
const ROW_SLOT = [
  "",
  "",
  "hidden sm:block",
  "hidden lg:block",
  "hidden xl:block",
  "hidden 2xl:block",
] as const;

/**
 * Placeholder rows for ProductGrid, the same size as real ProductCards, so the page
 * doesn't jump when the products arrive. `rows` full rows at every screen width.
 */
export function ProductGridSkeleton({ rows = 1 }: { rows?: number }) {
  return (
    <div
      className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6"
      aria-hidden="true"
      data-testid="product-grid-skeleton"
    >
      {Array.from({ length: rows * 6 }).map((_, i) => (
        <div
          key={i}
          className={cn(
            "overflow-hidden rounded-[16px] border border-border bg-surface",
            // a row has 2–6 cards depending on width; drop the ones that would wrap
            i % 6 >= 2 && ROW_SLOT[i % 6],
          )}
        >
          <Skeleton className="aspect-4/3 w-full rounded-none" />
          <div className="flex flex-col gap-1.5 p-3">
            <div className="min-h-10 space-y-1.5 pt-0.5">
              <Skeleton className="h-3.5 w-4/5" />
              <Skeleton className="h-3.5 w-3/5" />
            </div>
            <Skeleton className="my-0.5 h-5 w-1/3" />
            <Skeleton className="my-0.5 h-3 w-2/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function LoadingGrid({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: count }).map((_, i) => (
        <ProductCardSkeleton key={i} />
      ))}
    </div>
  );
}
