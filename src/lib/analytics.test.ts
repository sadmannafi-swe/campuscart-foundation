import { describe, expect, it } from "vitest";
import { analyticsPageLocation, GA_SCRIPT_ORIGIN, shouldTrack } from "./analytics";
import { buildCsp } from "../../scripts/csp.mjs";

describe("analytics", () => {
  it("runs only on the public site", () => {
    expect(shouldTrack("https://www.campuscart.com.bd")).toBe(true);
    expect(shouldTrack("https://campuscart-foundation.vercel.app")).toBe(false);
    expect(shouldTrack("http://localhost:5173")).toBe(false);
  });

  it("never records tokens or search terms", () => {
    expect(analyticsPageLocation("/reset-password", "?token=secret123")).toBe(
      "https://www.campuscart.com.bd/reset-password",
    );
    expect(analyticsPageLocation("/products", "?q=my+phone+017&category=books")).toBe(
      "https://www.campuscart.com.bd/products?category=books",
    );
    expect(analyticsPageLocation("/diu", "")).toBe("https://www.campuscart.com.bd/diu");
  });

  it("is allowed by the Content-Security-Policy", () => {
    const csp = buildCsp("<html></html>");
    expect(csp).toMatch(new RegExp(`script-src [^;]*${GA_SCRIPT_ORIGIN.replace(/\./g, "\\.")}`));
    expect(csp).toMatch(/connect-src [^;]*https:\/\/\*\.google-analytics\.com/);
  });
});
