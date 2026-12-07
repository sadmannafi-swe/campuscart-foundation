import { describe, expect, it } from "vitest";
import { writeLimitFor } from "./userRateLimit";

describe("per-account write limits", () => {
  it("gives sensitive actions their own, tighter buckets", () => {
    expect(writeLimitFor("POST", "/orders")).toMatchObject({ bucket: "checkout", max: 20 });
    expect(writeLimitFor("POST", "/chat/conversations/abc/messages").bucket).toBe("chat");
    expect(writeLimitFor("POST", "/chat/open").bucket).toBe("chat");
    expect(writeLimitFor("POST", "/reports").bucket).toBe("report");
    expect(writeLimitFor("POST", "/complaints")).toMatchObject({ bucket: "complaint", max: 5 });
    expect(writeLimitFor("POST", "/preowned").bucket).toBe("listing");
    expect(writeLimitFor("POST", "/seller/products/").bucket).toBe("listing");
    expect(writeLimitFor("POST", "/uploads/sign").bucket).toBe("upload");
    expect(writeLimitFor("POST", "/seller/payments").bucket).toBe("payment");
  });

  it("everything else shares a generous general bucket", () => {
    expect(writeLimitFor("POST", "/orders/123/cancel").bucket).toBe("write");
    expect(writeLimitFor("PATCH", "/me").bucket).toBe("write");
    expect(writeLimitFor("DELETE", "/preowned/1").bucket).toBe("write");
  });
});
