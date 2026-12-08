import { useId, useState, type Ref } from "react";
import { CUSTOM_CATEGORY_MAX, checkCustomCategory, repeatedCategory } from "@shared/categories";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/**
 * The name given to an "Others" category, checked by the same rule as the API
 * (shared/categories.ts) once the field has been left. When the name repeats a listed
 * category, the note offers that category instead.
 */
export function OtherCategoryField({
  value,
  onChange,
  listed,
  onChoose,
  hint,
  inputRef,
  label = "Name the category",
  placeholder = "e.g. Musical instruments",
  optional = false,
  inputClassName,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  /** The category names already offered, without "Others". */
  listed: readonly string[];
  /** Switch to a listed category the name repeats. */
  onChoose?: (listedName: string) => void;
  hint: string;
  inputRef?: Ref<HTMLInputElement>;
  label?: string;
  placeholder?: string;
  /** Leaving it empty is allowed (a record saved before custom names existed). */
  optional?: boolean;
  inputClassName?: string;
  className?: string;
}) {
  const id = useId();
  const [touched, setTouched] = useState(false);
  const check = checkCustomCategory(value, listed);
  const empty = value.trim() === "";
  const error = touched && "error" in check && !(optional && empty) ? check.error : null;
  const repeated = error ? repeatedCategory(value, listed) : null;
  return (
    <div className={cn("wiz-rise space-y-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        ref={inputRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => setTouched(true)}
        maxLength={CUSTOM_CATEGORY_MAX}
        placeholder={placeholder}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-note`}
        className={inputClassName}
      />
      <p
        id={`${id}-note`}
        aria-live="polite"
        className={cn("text-xs", error ? "text-destructive" : "text-muted-foreground")}
      >
        {error ?? hint}
        {repeated && onChoose && (
          <>
            {" "}
            <button
              type="button"
              onClick={() => onChoose(repeated)}
              className="cursor-pointer font-semibold text-primary underline underline-offset-2"
            >
              Choose {repeated}
            </button>
          </>
        )}
      </p>
    </div>
  );
}
