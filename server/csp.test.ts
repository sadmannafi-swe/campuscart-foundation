import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildCsp, inlineScriptHashes } from "../scripts/csp.mjs";

const sha = (s: string) => `'sha256-${createHash("sha256").update(s).digest("base64")}'`;

describe("content security policy", () => {
  it("allows exactly the inline scripts present, by hash", () => {
    const html = `<script>a()</script><script type="module" src="/x.js"></script><script>
b()</script>`;
    expect(inlineScriptHashes(html)).toEqual([sha("a()"), sha("\nb()")]);
  });

  it("covers the real index.html theme script and forbids framing, plugins and inline script", () => {
    const html = readFileSync("index.html", "utf8");
    const csp = buildCsp(html);
    expect(inlineScriptHashes(html)).toHaveLength(1);
    const script = csp.split("; ").find((d) => d.startsWith("script-src"))!;
    expect(script).not.toContain("unsafe-inline");
    expect(script).not.toContain("unsafe-eval");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("connect-src 'self' https://api.cloudinary.com");
  });

  it("allows fonts and styles only from our own origin (fonts are self-hosted)", () => {
    const html = readFileSync("index.html", "utf8");
    const csp = buildCsp(html);
    const directive = (name: string) => csp.split("; ").find((d) => d.startsWith(name + " "))!;
    expect(directive("font-src")).toBe("font-src 'self'");
    expect(directive("style-src")).toBe("style-src 'self' 'unsafe-inline'");
    expect(csp).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
    expect(html).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
  });
});
