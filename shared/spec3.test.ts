/** Spec 3 helpers: phonetic search keys, word counts and the Confirm Password check. */
import { describe, expect, it } from "vitest";
import { countWords, signUpPasswordProblem, storeDescriptionProblem } from "./accountForms";
import { phoneticKey, phoneticScore, rankTexts, romanizeBangla } from "./search";
import { chargeProblem, quoteDelivery, storeZones } from "./delivery";

describe("Bangla / Banglish phonetic keys", () => {
  it("gives কোলবালিশ and its Banglish spellings one key", () => {
    for (const w of ["কোলবালিশ", "kolbalish", "kulbalish", "kolbalis"])
      expect(phoneticKey(w), w).toBe("klbls");
  });
  it("romanizes Bangla like Avro", () => {
    expect(romanizeBangla("কোলবালিশ")).toBe("kolbalish");
    expect(romanizeBangla("চেয়ার")).toBe("cheyar");
    expect(romanizeBangla("মশারি")).toBe("mshari");
  });
  it("short words fall back to a vowelled key matched exactly", () => {
    expect(phoneticKey("কাঁথা")).toBe(phoneticKey("katha"));
    expect(phoneticKey("kol")).toBe("");
  });
  it("only scores across scripts, never Latin to Latin", () => {
    expect(phoneticScore("kolbalish", "কোলবালিশ")).toBeGreaterThan(0);
    expect(phoneticScore("cake", "coke")).toBe(0);
    expect(phoneticScore("table", "টেবিল")).toBeGreaterThan(0);
    expect(phoneticScore("laptop", "কোলবালিশ")).toBe(0);
  });
  it("store-name suggestions: spaced, joined and typo'd spellings", () => {
    const names = ["কোলবালিশ ঘর", "Gadget Hub", "কোল বালিশ স্টোর"];
    for (const q of ["kolbalish", "kol balish", "kulbalish", "কোলবালিশ"])
      expect(
        rankTexts(q, names, (n) => n),
        q,
      ).toContain("কোলবালিশ ঘর");
    expect(rankTexts("kolbalish", names, (n) => n)).toContain("কোল বালিশ স্টোর");
    expect(rankTexts("gadget", names, (n) => n)).toEqual(["Gadget Hub"]);
  });
});

describe("account forms", () => {
  it("Confirm Password must be present and match", () => {
    expect(signUpPasswordProblem("password123", undefined)).toMatch(/confirm/i);
    expect(signUpPasswordProblem("password123", "")).toMatch(/confirm/i);
    expect(signUpPasswordProblem("password123", "password12")).toMatch(/do not match/i);
    expect(signUpPasswordProblem("password123", "password123")).toBeNull();
  });
  it("counts words, not characters; 500 words max", () => {
    expect(countWords("")).toBe(0);
    expect(countWords("  one   two\nthree ")).toBe(3);
    expect(countWords("বাংলা লেখা চলবে")).toBe(3);
    const n = (k: number) => Array.from({ length: k }, () => "w").join(" ");
    expect(storeDescriptionProblem(n(500))).toBeNull();
    expect(storeDescriptionProblem(n(501))).toMatch(/500 words/);
  });
});

describe("delivery charges", () => {
  it("an offered zone needs a charge or explicit Free", () => {
    expect(chargeProblem({ charge: 0, free: false, active: true })).toBeTruthy();
    expect(chargeProblem({ charge: 0, free: true, active: true })).toBeNull();
    expect(chargeProblem({ charge: 0, free: false, active: false })).toBeNull();
    expect(chargeProblem({ charge: 30, free: false, active: true })).toBeNull();
  });
  it("a shared hall charge applies to every active hall", () => {
    const settings = {
      zones: { hall: { charge: 0, free: true, active: true } },
      halls: {
        yksg_1: { charge: 10, free: false, active: true },
        rasg_1: { charge: 10, free: false, active: false },
      },
      hall_shared: { charge: 35, free: false },
    };
    const hall = storeZones(settings).find((z) => z.key === "hall")!;
    expect(hall.halls!.every((h) => h.charge === 35)).toBe(true);
    expect(hall.halls!.some((h) => h.key === "rasg_1")).toBe(false);
    const q = quoteDelivery(settings, { method: "delivery", zone: "hall", hall: "yksg_2" });
    expect(q).toMatchObject({ ok: true, charge: 35, hall: "YKSG - 2" });
  });
});
