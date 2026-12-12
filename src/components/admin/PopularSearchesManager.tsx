import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  POPULAR_SEARCH_MAX,
  POPULAR_TERM_MAX,
  validatePopularSearches,
} from "@shared/popularSearches";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAdminPopularSearches, useSavePopularSearches } from "@/lib/popularSearches";

/** Admin: the "Popular right now" terms shown in the search box and on the homepage. */
export function PopularSearchesManager() {
  const { data, isLoading } = useAdminPopularSearches();
  const save = useSavePopularSearches();
  const [terms, setTerms] = useState<string[] | null>(null);
  const [draft, setDraft] = useState("");
  useEffect(() => {
    if (data && terms === null) setTerms(data.terms);
  }, [data, terms]);

  const list = terms ?? [];
  const check = validatePopularSearches(list);
  const dirty = data ? JSON.stringify(data.terms) !== JSON.stringify(list) : false;
  const setAt = (i: number, v: string) =>
    setTerms(list.map((t, j) => (j === i ? v.slice(0, POPULAR_TERM_MAX) : t)));
  const move = (i: number, d: -1 | 1) => {
    const next = [...list];
    const [t] = next.splice(i, 1);
    next.splice(i + d, 0, t!);
    setTerms(next);
  };
  function add() {
    const t = draft.trim();
    if (!t) return;
    const next = validatePopularSearches([...list, t]);
    if (!next.ok) return void toast.error(next.error);
    setTerms(next.terms);
    setDraft("");
  }
  async function onSave() {
    if (!check.ok) return void toast.error(check.error);
    try {
      const saved = await save.mutateAsync(check.terms);
      setTerms(saved.terms);
      toast.success("Popular searches saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    }
  }

  return (
    <section className="mb-8" data-testid="popular-searches-admin">
      <h2 className="text-xl font-semibold">Popular searches</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Shown as "Popular right now" in the search box and on the homepage. Up to{" "}
        {POPULAR_SEARCH_MAX}; empty and duplicate terms aren't allowed.
      </p>
      {isLoading || terms === null ? (
        <Loader2 className="mt-4 size-5 animate-spin text-primary" />
      ) : (
        <div className="card-surface mt-3 space-y-2 p-4">
          {list.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No popular searches — the row is hidden.
            </p>
          )}
          <ul className="space-y-1.5">
            {list.map((t, i) => (
              <li key={i} className="flex items-center gap-1.5">
                <Input
                  value={t}
                  aria-label={`Popular search ${i + 1}`}
                  onChange={(e) => setAt(i, e.target.value)}
                  className="h-9"
                />
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={`Move ${t} up`}
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                >
                  <ArrowUp className="size-4" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={`Move ${t} down`}
                  disabled={i === list.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown className="size-4" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={`Remove ${t}`}
                  onClick={() => setTerms(list.filter((_, j) => j !== i))}
                >
                  <Trash2 className="size-4 text-destructive" />
                </Button>
              </li>
            ))}
          </ul>
          {list.length < POPULAR_SEARCH_MAX && (
            <form
              className="flex gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                add();
              }}
            >
              <Input
                value={draft}
                onChange={(e) => setDraft(e.target.value.slice(0, POPULAR_TERM_MAX))}
                placeholder="Add a search term"
                aria-label="New popular search"
                className="h-9"
              />
              <Button type="submit" size="sm" variant="outline" disabled={!draft.trim()}>
                <Plus className="size-4" aria-hidden="true" />
                Add
              </Button>
            </form>
          )}
          {!check.ok && <p className="text-xs text-destructive">{check.error}</p>}
          <div className="flex justify-end">
            <Button size="sm" onClick={() => void onSave()} disabled={!dirty || save.isPending}>
              {save.isPending && <Loader2 className="size-4 animate-spin" />}
              Save
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
