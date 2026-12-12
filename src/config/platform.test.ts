import { describe, expect, it } from "vitest";
import { ADMIN_WHATSAPP_NUMBER, adminWhatsAppLink, formatBdNumber } from "./platform";

describe("support contact", () => {
  it("is a real Bangladeshi mobile number, not the old placeholder", () => {
    expect(ADMIN_WHATSAPP_NUMBER).toMatch(/^8801[3-9]\d{8}$/);
    expect(ADMIN_WHATSAPP_NUMBER).not.toBe("8801700000000");
  });

  it("links to WhatsApp with the message", () => {
    expect(adminWhatsAppLink("Hi & hello")).toBe(
      `https://wa.me/${ADMIN_WHATSAPP_NUMBER}?text=Hi%20%26%20hello`,
    );
  });

  it("writes the number the way people read it", () => {
    expect(formatBdNumber("8801883240405")).toBe("+880 1883-240405");
    expect(formatBdNumber("12345")).toBe("+12345");
  });
});
