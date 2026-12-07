import { afterEach, describe, expect, it, vi } from "vitest";
import { describeError, errorMessage, logError, redact } from "./log";

// Fake credentials only.
const URI = "mongodb+srv://app-user:fake-password-123@cluster0.example.net/campuscart";

describe("redact", () => {
  it("removes credentials from connection strings and URLs", () => {
    expect(redact(`connect ${URI} failed`)).toBe(
      "connect mongodb+srv://***@cluster0.example.net/campuscart failed",
    );
    expect(redact("https://user:pw@api.example.com/x")).toBe("https://***@api.example.com/x");
  });

  it("removes bearer tokens and secret-named values", () => {
    expect(redact("Authorization: Bearer abcdefghijklmnop")).toBe("Authorization: Bearer ***");
    expect(redact("CRON_SECRET=abc123def456 next")).toBe("CRON_SECRET=*** next");
    expect(redact('{"client_secret":"s3cr3t","ok":1}')).toBe('{"client_secret":"***","ok":1}');
    expect(redact("refresh_token: 1//0gabc")).toBe("refresh_token: ***");
    expect(redact("?api_key=zzz&x=1")).toBe("?api_key=***&x=1");
  });

  it("leaves ordinary text alone", () => {
    const text = "Order 42 delivered to Dhanmondi; total 1200";
    expect(redact(text)).toBe(text);
  });
});

describe("describeError / errorMessage / logError", () => {
  afterEach(() => vi.restoreAllMocks());

  it("redacts the message, the stack and the cause", () => {
    const err = new Error(`could not reach ${URI}`, { cause: new Error(`retry ${URI}`) });
    const out = describeError(err);
    expect(out).not.toContain("fake-password-123");
    expect(out).toContain("Caused by:");
    expect(errorMessage(err)).toBe(
      "could not reach mongodb+srv://***@cluster0.example.net/campuscart",
    );
  });

  it("handles non-Error values", () => {
    expect(describeError(`x ${URI}`)).not.toContain("fake-password-123");
    expect(describeError({ uri: URI })).not.toContain("fake-password-123");
    const circular: Record<string, unknown> = {};
    circular["self"] = circular;
    expect(() => describeError(circular)).not.toThrow();
  });

  it("logs one redacted line", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    logError("db", new Error(`boom ${URI}`), "while connecting");
    expect(spy).toHaveBeenCalledTimes(1);
    const line = String(spy.mock.calls[0]?.[0]);
    expect(line.startsWith("[db] while connecting Error: boom")).toBe(true);
    expect(line).not.toContain("fake-password-123");
  });
});
