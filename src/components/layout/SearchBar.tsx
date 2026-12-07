import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Search, Store as StoreIcon, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { categories } from "@/data/marketplace";
import { useLiveStores, useProductSuggestions } from "@/lib/liveCatalog";
import type { Store } from "@/lib/types";

interface SearchBarProps {
  placeholder?: string;
  defaultValue?: string;
  className?: string;
  autoFocus?: boolean;
  onSubmitted?: () => void;
}

const STORAGE_KEY = "campuscart:recent-searches";
/** Words the empty search bar types out in turn, as a hint of what can be found. */
const HINT_WORDS = [
  "textbooks",
  "laptops",
  "jerseys",
  "class notes",
  "hostel essentials",
  "headphones",
  "campus stores",
];

/**
 * Types each hint word, pauses, erases it and moves to the next. Runs only while
 * `active` (the bar is empty and not focused) and never with reduced motion, in which
 * case it returns null and the normal placeholder is shown.
 */
function useTypedHint(active: boolean): string | null {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    if (!active || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setText(null);
      return;
    }
    let word = 0;
    let len = 0;
    let deleting = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const target = HINT_WORDS[word] ?? "";
      len += deleting ? -1 : 1;
      setText(target.slice(0, len));
      let delay = deleting ? 45 : 85;
      if (!deleting && len === target.length) {
        deleting = true;
        delay = 1600;
      } else if (deleting && len === 0) {
        deleting = false;
        word = (word + 1) % HINT_WORDS.length;
        delay = 350;
      }
      timer = setTimeout(tick, delay);
    };
    setText("");
    timer = setTimeout(tick, 600);
    return () => clearTimeout(timer);
  }, [active]);
  return text;
}
const popularSearches = ["Notes", "Jersey", "Backpack", "Textbook", "Water bottle", "Headphones"];

function readRecents(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === "string").slice(0, 6)
      : [];
  } catch {
    return [];
  }
}

function writeRecents(list: string[]) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, 6)));
  } catch {
    /* ignore */
  }
}

interface Suggestion {
  label: string;
  kind: "product" | "store" | "category";
}

function buildSuggestions(query: string, productNames: string[], stores: Store[]): Suggestion[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const out: Suggestion[] = [];
  // Names arrive a moment after typing pauses: keep only those matching the text now.
  for (const name of productNames) {
    if (out.length >= 5) break;
    if (name.toLowerCase().includes(q)) out.push({ label: name, kind: "product" });
  }
  for (const s of stores) {
    if (out.length >= 7) break;
    if (s.name.toLowerCase().includes(q)) out.push({ label: s.name, kind: "store" });
  }
  for (const c of categories) {
    if (out.length >= 8) break;
    if (c.name.toLowerCase().includes(q)) out.push({ label: c.name, kind: "category" });
  }
  return out;
}

export function SearchBar({
  placeholder,
  defaultValue = "",
  className,
  autoFocus,
  onSubmitted,
}: SearchBarProps) {
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const [recents, setRecents] = useState<string[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputId = useId();
  const navigate = useNavigate();

  useEffect(() => {
    setRecents(readRecents());
  }, []);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent | TouchEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
    };
  }, [open]);

  // Asked for only once the dropdown opens, not on every page load.
  const productNames = useProductSuggestions(value, open);
  const { stores } = useLiveStores({ enabled: open });
  const suggestions = buildSuggestions(value, productNames, stores);
  const hint = useTypedHint(!value && !focused);

  function runSearch(term: string) {
    const q = term.trim();
    if (q) {
      const next = [q, ...recents.filter((r) => r.toLowerCase() !== q.toLowerCase())].slice(0, 6);
      setRecents(next);
      writeRecents(next);
    }
    setOpen(false);
    navigate({
      to: "/products",
      search: { q: q || undefined, category: undefined, sort: undefined },
    });
    onSubmitted?.();
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    runSearch(value);
  }

  function removeRecent(term: string) {
    const next = recents.filter((r) => r !== term);
    setRecents(next);
    writeRecents(next);
  }

  const showDropdown = open && (value.trim() ? suggestions.length > 0 : true);

  return (
    <div ref={containerRef} className={cn("relative w-full", className)}>
      <form role="search" autoComplete="off" onSubmit={handleSubmit} className="w-full">
        <label htmlFor={inputId} className="sr-only">
          Search CampusCart
        </label>

        <div
          data-focused={focused}
          className={cn(
            "sb-field relative flex items-center rounded-full border border-border bg-surface transition-[border-color,box-shadow] duration-200",
            focused && "border-transparent ring-4 ring-bloom/25",
          )}
        >
          <Search
            className="sb-icon pointer-events-none absolute left-3.5 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          {hint !== null && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-10 right-24 flex items-center overflow-hidden whitespace-nowrap text-base text-muted-foreground md:text-sm"
            >
              Search&nbsp;<span className="sb-hint-word">{hint}</span>
              <span className="sb-caret" />
            </span>
          )}

          <input
            id={inputId}
            type="search"
            name="campuscart-search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            role="combobox"
            aria-expanded={showDropdown}
            aria-autocomplete="list"
            value={value}
            autoFocus={autoFocus}
            onFocus={() => {
              setFocused(true);
              setOpen(true);
            }}
            onBlur={() => setFocused(false)}
            onChange={(e) => {
              setValue(e.target.value);
              setOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setOpen(false);
            }}
            placeholder={placeholder ?? "Search products, stores or categories"}
            className={cn(
              "h-10 w-full rounded-full bg-transparent pl-10 pr-24 text-base outline-none placeholder:text-muted-foreground md:text-sm",
              hint !== null && "placeholder:text-transparent",
            )}
          />

          <button
            type="submit"
            className="sb-button right-1.5 inline-flex h-8 items-center rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground transition-[background-color,transform] hover:bg-primary/90 active:scale-95"
          >
            Search
          </button>
        </div>
      </form>

      {showDropdown && (
        <div className="absolute left-0 right-0 top-[calc(100%+0.5rem)] z-50 max-h-[70vh] overflow-y-auto rounded-xl border border-border bg-surface p-2 shadow-lg">
          {value.trim() ? (
            <ul className="space-y-0.5">
              {suggestions.map((s) => (
                <li key={`${s.kind}-${s.label}`}>
                  <button
                    type="button"
                    onClick={() => runSearch(s.label)}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-muted"
                  >
                    {s.kind === "store" ? (
                      <StoreIcon
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    ) : (
                      <Search
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    )}
                    <span className="min-w-0 flex-1 truncate">{s.label}</span>
                    {s.kind !== "product" && (
                      <span className="shrink-0 text-[11px] capitalize text-muted-foreground">
                        {s.kind}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="space-y-1">
              {recents.length > 0 && (
                <div>
                  <div className="flex items-center justify-between px-2.5 py-1.5">
                    <span className="text-[11px] font-semibold text-muted-foreground">
                      Recent searches
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setRecents([]);
                        writeRecents([]);
                      }}
                      className="text-xs font-semibold text-primary hover:underline"
                    >
                      Clear all
                    </button>
                  </div>
                  <ul className="space-y-0.5">
                    {recents.map((term) => (
                      <li
                        key={term}
                        className="group/row flex items-center rounded-lg hover:bg-muted"
                      >
                        <button
                          type="button"
                          onClick={() => runSearch(term)}
                          className="flex min-w-0 flex-1 items-center gap-2.5 px-2.5 py-2 text-left text-sm"
                        >
                          <Search
                            className="size-4 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                          <span className="min-w-0 flex-1 truncate">{term}</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${term}`}
                          onClick={() => removeRecent(term)}
                          className="mr-1.5 grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        >
                          <X className="size-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="px-2.5 pb-1 pt-1.5">
                <span className="text-[11px] font-semibold text-muted-foreground">
                  Popular right now
                </span>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {popularSearches.map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => runSearch(term)}
                      className="rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-medium transition-colors hover:border-primary/50 hover:bg-primary-soft hover:text-primary"
                    >
                      {term}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
