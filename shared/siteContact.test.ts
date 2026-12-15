import { describe, expect, it } from "vitest";
import {
  DEFAULT_MARKETPLACE_CONTACT,
  formatPhone,
  normalizeEmail,
  normalizePhone,
  normalizeSocialUrl,
  publicContact,
  validateContact,
  whatsAppLink,
  type ContactInput,
} from "./siteContact";

const id = () => "new-id";
const form = (over: Partial<ContactInput> = {}): ContactInput => ({
  support_phone: "",
  emergency_phone: "",
  whatsapp: "",
  support_email: "",
  social: [],
  ...over,
});

describe("marketplace contact settings", () => {
  it("defaults to the support WhatsApp number the site already showed, and nothing invented", () => {
    expect(DEFAULT_MARKETPLACE_CONTACT.whatsapp).toBe("+8801883240405");
    expect(DEFAULT_MARKETPLACE_CONTACT.support_phone).toBeNull();
    expect(DEFAULT_MARKETPLACE_CONTACT.support_email).toBeNull();
    expect(DEFAULT_MARKETPLACE_CONTACT.social).toEqual([]);
  });

  it("accepts Bangladeshi numbers as people type them and stores one form", () => {
    for (const typed of ["01883240405", "+880 1883-240405", "8801883240405", "01883 240405"])
      expect(normalizePhone(typed, "WhatsApp")).toEqual({ ok: true, value: "+8801883240405" });
    expect(normalizePhone("02-55012345", "Support")).toEqual({
      ok: true,
      value: "+880255012345",
    });
    expect(normalizePhone("+44 20 7946 0958", "Support")).toEqual({
      ok: true,
      value: "+442079460958",
    });
    expect(normalizePhone("", "Support")).toEqual({ ok: true, value: null });
  });

  it("refuses numbers that can't be dialled", () => {
    for (const bad of [
      "0188324040",
      "018832404051",
      "01283240405",
      "abc",
      "+880 123",
      "4479460958",
    ])
      expect(normalizePhone(bad, "WhatsApp").ok, bad).toBe(false);
  });

  it("writes and links numbers the way people use them", () => {
    expect(formatPhone("+8801883240405")).toBe("+880 1883-240405");
    expect(whatsAppLink("+8801883240405", "Hi & hello")).toBe(
      "https://wa.me/8801883240405?text=Hi%20%26%20hello",
    );
  });

  it("checks e-mail addresses", () => {
    expect(normalizeEmail(" Help@CampusCart.com.bd ")).toEqual({
      ok: true,
      value: "help@campuscart.com.bd",
    });
    expect(normalizeEmail("not-an-email").ok).toBe(false);
  });

  it("accepts only https pages on the platform's own site", () => {
    expect(normalizeSocialUrl("facebook.com/campuscart", "facebook")).toEqual({
      ok: true,
      value: "https://facebook.com/campuscart",
    });
    expect(normalizeSocialUrl("https://www.instagram.com/campuscart/", "instagram").ok).toBe(true);
    expect(normalizeSocialUrl("https://youtu.be/abc", "youtube").ok).toBe(true);
    expect(normalizeSocialUrl("https://www.threads.net/@campuscart", "other").ok).toBe(true);
    // Wrong site, plain http, script links, the platform's home page.
    expect(normalizeSocialUrl("https://evil.example/facebook.com", "facebook").ok).toBe(false);
    expect(normalizeSocialUrl("https://facebook.com.evil.example/x", "facebook").ok).toBe(false);
    expect(normalizeSocialUrl("http://facebook.com/campuscart", "facebook").ok).toBe(false);
    expect(normalizeSocialUrl("javascript:alert(1)", "other").ok).toBe(false);
    expect(normalizeSocialUrl("https://www.linkedin.com/", "linkedin").ok).toBe(false);
  });

  it("validates a whole form and keeps inactive accounts out of the public copy", () => {
    const v = validateContact(
      form({
        whatsapp: "01883240405",
        social: [
          { platform: "facebook", label: "", url: "facebook.com/cc", active: true },
          {
            id: "keep-me",
            platform: "youtube",
            label: "@cc",
            url: "https://youtube.com/@cc",
            active: false,
          },
        ],
      }),
      id,
    );
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.value.social.map((s) => s.id)).toEqual(["new-id", "keep-me"]);
    const pub = publicContact({ ...v.value, updated_at: null });
    expect(pub.social.map((s) => s.platform)).toEqual(["facebook"]);
    expect("updated_at" in pub).toBe(false);
  });

  it("refuses duplicates, unnamed “Other” accounts and markup in labels", () => {
    const fb = { platform: "facebook" as const, label: "", url: "facebook.com/cc", active: true };
    expect(validateContact(form({ social: [fb, fb] }), id).ok).toBe(false);
    expect(
      validateContact(
        form({
          social: [{ platform: "other", label: "", url: "https://a.example/x", active: true }],
        }),
        id,
      ).ok,
    ).toBe(false);
    expect(validateContact(form({ social: [{ ...fb, label: "<b>hi</b>" }] }), id).ok).toBe(false);
  });
});
