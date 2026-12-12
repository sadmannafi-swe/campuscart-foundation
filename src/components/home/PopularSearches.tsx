import { Link } from "@tanstack/react-router";
import { TrendingUp } from "lucide-react";
import { usePopularSearchesState } from "@/lib/popularSearches";

/** Homepage chips: the admin-edited "Popular right now" searches. */
export function PopularSearches() {
  const { terms, loading } = usePopularSearchesState();
  // While loading, keep the row's height so the page below doesn't jump.
  if (loading) return <div className="mt-5 h-[50px]" aria-hidden="true" />;
  if (terms.length === 0) return null;
  return (
    <section aria-labelledby="popular-h" className="mt-5" data-testid="home-popular-searches">
      <h2
        id="popular-h"
        className="flex items-center gap-1.5 text-sm font-semibold text-muted-foreground"
      >
        <TrendingUp className="size-4 text-primary" aria-hidden="true" />
        Popular right now
      </h2>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {terms.map((term) => (
          <Link
            key={term}
            to="/products"
            search={{ q: term, category: undefined, sort: undefined }}
            className="rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium transition-colors hover:border-primary/50 hover:bg-primary-soft hover:text-primary"
          >
            {term}
          </Link>
        ))}
      </div>
    </section>
  );
}
