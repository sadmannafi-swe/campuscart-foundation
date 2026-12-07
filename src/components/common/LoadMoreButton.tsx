import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * "Load more" under a paged product list, with how many of the total are shown. Past the
 * API's page limit there is no next page: the visitor is asked to narrow the search.
 */
export function LoadMoreButton({
  shown,
  total,
  hasMore,
  loading,
  onLoadMore,
}: {
  shown: number;
  total: number;
  hasMore: boolean;
  loading: boolean;
  onLoadMore: () => void;
}) {
  if (!hasMore) {
    if (shown >= total) return null;
    return (
      <p className="mt-6 text-center text-xs text-muted-foreground">
        Showing {shown} of {total}. Search or filter to see the rest.
      </p>
    );
  }
  return (
    <div className="mt-6 flex flex-col items-center gap-2">
      <p className="text-xs text-muted-foreground" aria-live="polite">
        Showing {shown} of {total}
      </p>
      <Button variant="outline" onClick={onLoadMore} disabled={loading} aria-busy={loading}>
        {loading && <Loader2 className="animate-spin" aria-hidden="true" />}
        Load more
      </Button>
    </div>
  );
}
