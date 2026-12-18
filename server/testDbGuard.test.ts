import { describe, expect, it } from "vitest";
import { databaseTestFiles, testDbDecision } from "./testDbGuard";

const URI_KEY = ["TEST", "DATABASE", "URL"].join("_");

describe("test database guard", () => {
  it("checks the database whenever a URI is given", () => {
    expect(testDbDecision({ [URI_KEY]: "postgresql://postgres:x@127.0.0.1:5432/postgres" })).toBe(
      "check",
    );
    expect(testDbDecision({ [URI_KEY]: "postgresql://x", CI: "true" })).toBe("check");
  });

  it("fails without a database in CI or when explicitly required", () => {
    expect(testDbDecision({ CI: "true" })).toBe("fail");
    expect(testDbDecision({ CI: "1" })).toBe("fail");
    expect(testDbDecision({ REQUIRE_TEST_DB: "1" })).toBe("fail");
  });

  it("only warns locally", () => {
    expect(testDbDecision({})).toBe("warn");
    expect(testDbDecision({ CI: "false", REQUIRE_TEST_DB: "0" })).toBe("warn");
  });

  it("finds the API test files that need the database", () => {
    const files = databaseTestFiles();
    expect(files).toContain("server/api.test.ts");
    expect(files).toContain("server/authIndexes.test.ts");
    expect(files).not.toContain("server/testDbGuard.test.ts");
    expect(files.length).toBeGreaterThanOrEqual(10);
  });
});
