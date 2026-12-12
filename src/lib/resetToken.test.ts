import { afterEach, describe, expect, it, vi } from "vitest";
import { resetToken, takeResetTokenFromAddress } from "./resetToken";

/** A minimal window whose address bar replaceState can change. */
function stubAddress(href: string) {
  const location = new URL(href);
  const replaceState = vi.fn((_state: unknown, _unused: string, url: string) => {
    const next = new URL(url, location);
    location.href = next.href;
  });
  vi.stubGlobal("window", { location, history: { state: null, replaceState } });
  return { location, replaceState };
}

afterEach(() => vi.unstubAllGlobals());

describe("reset token", () => {
  it("moves the token from the address into memory", () => {
    const { location } = stubAddress(
      "https://www.campuscart.com.bd/reset-password?token=abc123&x=1",
    );
    takeResetTokenFromAddress();
    expect(resetToken()).toBe("abc123");
    expect(location.pathname + location.search).toBe("/reset-password?x=1");
  });

  it("leaves other pages alone", () => {
    const { replaceState } = stubAddress("https://www.campuscart.com.bd/products?token=keep");
    takeResetTokenFromAddress();
    expect(replaceState).not.toHaveBeenCalled();
  });
});
