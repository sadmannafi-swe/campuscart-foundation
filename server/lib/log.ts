/**
 * Log redaction: a connection string, token or password must never reach a log
 * line (Vercel runtime logs are visible to everyone on the project) or an error
 * stored in the database.
 */

const REDACTIONS: [RegExp, string][] = [
  // Credentials inside any URL / connection string: scheme://user:pass@host → scheme://***@host
  [/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@'"]+@/gi, "$1***@"],
  // Bearer / Basic authorization values.
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/g, "$1 ***"],
  // key=value / "key": "value" pairs whose name says secret.
  [
    /\b([\w-]*(?:secret|password|passwd|token|api[_-]?key)[\w-]*)(["']?\s*[:=]\s*["']?)[^\s"'&,;]+/gi,
    "$1$2***",
  ],
];

/** Remove credentials from text that is about to be logged or stored. */
export function redact(text: string): string {
  return REDACTIONS.reduce((out, [re, sub]) => out.replace(re, sub), text);
}

/** A log-safe description of an error: stack and cause included, credentials removed. */
export function describeError(err: unknown, depth = 0): string {
  if (err instanceof Error) {
    const cause =
      err.cause && depth < 3 ? `\nCaused by: ${describeError(err.cause, depth + 1)}` : "";
    return redact(`${err.stack ?? `${err.name}: ${err.message}`}${cause}`);
  }
  if (typeof err === "string") return redact(err);
  try {
    return redact(JSON.stringify(err) ?? String(err));
  } catch {
    return redact(String(err));
  }
}

/** The message alone (no stack), redacted — for errors stored in the database. */
export function errorMessage(err: unknown, max = 500): string {
  const text = err instanceof Error ? err.message : String(err);
  return redact(text).slice(0, max);
}

/** console.error with credentials removed from the message and stack. */
export function logError(scope: string, err: unknown, context = ""): void {
  console.error(`[${scope}]${context ? ` ${redact(context)}` : ""} ${describeError(err)}`);
}
