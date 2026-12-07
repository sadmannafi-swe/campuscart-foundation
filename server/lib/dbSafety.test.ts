import { describe, expect, it } from "vitest";
import {
  assertSafeDevDatabase,
  assertSafeTestDatabase,
  isLocalMongoUri,
  mongoHosts,
  UnsafeDatabaseError,
} from "./dbSafety";

// Fake hosts and credentials only (example.* domains).
const REMOTE_SRV = "mongodb+srv://app:fake-password@cluster0.example.net/?retryWrites=true";
const REMOTE_STD =
  "mongodb://app:fake-password@db1.example.com:27017,db2.example.com:27017/?replicaSet=rs";
const LOCAL = "mongodb://127.0.0.1:27017/?replicaSet=rs0";

describe("mongoHosts / isLocalMongoUri", () => {
  it("extracts hosts without credentials or ports", () => {
    expect(mongoHosts(REMOTE_STD)).toEqual(["db1.example.com", "db2.example.com"]);
    expect(mongoHosts("mongodb://[::1]:27017/x")).toEqual(["[::1]"]);
    expect(mongoHosts("not a uri")).toEqual([]);
  });

  it("treats only loopback hosts as local, and SRV never", () => {
    expect(isLocalMongoUri(LOCAL)).toBe(true);
    expect(isLocalMongoUri("mongodb://localhost:27017")).toBe(true);
    expect(isLocalMongoUri("mongodb://[::1]:27017")).toBe(true);
    expect(isLocalMongoUri("mongodb://127.0.0.1:27017,db.example.com:27017")).toBe(false);
    expect(isLocalMongoUri(REMOTE_STD)).toBe(false);
    expect(isLocalMongoUri(REMOTE_SRV)).toBe(false);
    expect(isLocalMongoUri("mongodb+srv://localhost")).toBe(false);
    // A look-alike host name is not loopback.
    expect(isLocalMongoUri("mongodb://localhost.example.com:27017")).toBe(false);
  });
});

describe("assertSafeDevDatabase", () => {
  it("refuses a remote cluster with the production database name", () => {
    expect(() => assertSafeDevDatabase({ MONGODB_URI: REMOTE_SRV })).toThrow(UnsafeDatabaseError);
    expect(() =>
      assertSafeDevDatabase({ MONGODB_URI: REMOTE_SRV, MONGODB_DB: "campuscart" }),
    ).toThrow(/production database name/);
  });

  it("never prints the connection string", () => {
    try {
      assertSafeDevDatabase({ MONGODB_URI: REMOTE_SRV });
      throw new Error("expected a refusal");
    } catch (err) {
      expect((err as Error).message).not.toContain("fake-password");
      expect((err as Error).message).not.toContain("example.net");
    }
  });

  it("allows local databases, other database names, an explicit opt-in, and Vercel", () => {
    expect(() => assertSafeDevDatabase({ MONGODB_URI: LOCAL })).not.toThrow();
    expect(() =>
      assertSafeDevDatabase({ MONGODB_URI: REMOTE_SRV, MONGODB_DB: "campuscart_dev" }),
    ).not.toThrow();
    expect(() =>
      assertSafeDevDatabase({ MONGODB_URI: REMOTE_SRV, ALLOW_PRODUCTION_DB: "1" }),
    ).not.toThrow();
    expect(() => assertSafeDevDatabase({ MONGODB_URI: REMOTE_SRV, VERCEL: "1" })).not.toThrow();
    expect(() => assertSafeDevDatabase({})).not.toThrow();
  });
});

describe("assertSafeTestDatabase", () => {
  it("allows only a local test database unless explicitly allowed", () => {
    expect(() => assertSafeTestDatabase({ TEST_MONGODB_URI: LOCAL })).not.toThrow();
    expect(() => assertSafeTestDatabase({})).not.toThrow();
    expect(() => assertSafeTestDatabase({ TEST_MONGODB_URI: REMOTE_SRV })).toThrow(
      UnsafeDatabaseError,
    );
    expect(() =>
      assertSafeTestDatabase({ TEST_MONGODB_URI: REMOTE_STD, ALLOW_REMOTE_TEST_DB: "1" }),
    ).not.toThrow();
    expect(() =>
      assertSafeTestDatabase({ TEST_MONGODB_URI: REMOTE_STD, ALLOW_REMOTE_TEST_DB: "0" }),
    ).toThrow(UnsafeDatabaseError);
  });
});
