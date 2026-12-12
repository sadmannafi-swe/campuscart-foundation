/**
 * Password-reset links arrive as /reset-password?token=…. The token is taken out of the
 * address when the app starts, before the router or analytics (src/lib/analytics.ts)
 * read it, and kept in memory for the reset form. This keeps it out of browser history,
 * out of copied addresses and out of Google Analytics.
 */
let token: string | null = null;

/** Call once at startup, before the router is created. */
export function takeResetTokenFromAddress(): void {
  if (window.location.pathname.replace(/\/+$/, "") !== "/reset-password") return;
  const params = new URLSearchParams(window.location.search);
  const value = params.get("token");
  if (!value) return;
  token = value;
  params.delete("token");
  const query = params.toString();
  window.history.replaceState(
    window.history.state,
    "",
    `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`,
  );
}

/** The token from the link this page was opened with, if any. */
export function resetToken(): string | null {
  return token;
}
