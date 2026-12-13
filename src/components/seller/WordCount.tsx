import { countWords, STORE_DESC_MAX_WORDS } from "@shared/accountForms";
import { cn } from "@/lib/utils";

/** Live "125/500 words" counter for the store description; red once over the limit. */
export function WordCount({ text, max = STORE_DESC_MAX_WORDS }: { text: string; max?: number }) {
  const words = countWords(text);
  return (
    <span
      aria-live="polite"
      data-testid="word-count"
      className={cn(words > max ? "font-semibold text-destructive" : "text-muted-foreground")}
    >
      {words}/{max} words
    </span>
  );
}
