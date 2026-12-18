import { describe, expect, it } from "vitest";
import {
  assertSafeDevDatabase,
  assertSafeTestDatabase,
  isLocalMongoUri,
  isLocalPostgresUrl,
  mongoHosts,
  postgresHost,
  UnsafeDatabaseError,
} from "./dbSafety";

// Fake hosts and credentials only (example.* domains).
const REMOTE_PG =
  "postgresql://app:fake-password@ep-cool-name-123456-pooler.ap-southeast-1.aws.example.net/campuscart?sslmode=require";
const REMOTE_PG_DEV =
  "postgresql://app:fake-password@ep-cool-name-123456.ap-southeast-1.aws.example.net/campuscart_preview?sslmode=require";
const LOCAL_PG = "postgresql://postgres:localdev@127.0.0.1:5432/postgres";
const REMOTE_SRV = "mongodb+srv://app:fake-password@cluster0.example.net/?retryWrites=true";
const REMOTE_STD =
  "mongodb://app:fake-password@db1.example.com:27017,db2.example.com:27017/?replicaSet=rs";
const LOCAL = "mongodb://127.0.0.1:27017/?replicaSet=rs0";

describe("postgresHost / isLocalPostgresUrl", () => {
  it("reads the host without credentials", () => {
    expect(postgresHost(REMOTE_PG)).toBe(
      "ep-cool-name-123456-pooler.ap-southeast-1.aws.example.net",
    );
    expect(postgresHost("postgres://u:p@[::1]:5432/x")).toBe("[::1]");
    expect(postgresHost("not a url")).toBe("");
    expect(postgresHost("mongodb://127.0.0.1:27017")).toBe("");
  });

  it("treats only loopback hosts as local", () => {
    expect(isLocalPostgresUrl(LOCAL_PG)).toBe(true);
    expect(isLocalPostgresUrl("postgresql://u:p@localhost:5432/db")).toBe(true);
    expect(isLocalPostgresUrl("postgresql://u:p@[::1]:5432/db")).toBe(true);
    expect(isLocalPostgresUrl(REMOTE_PG)).toBe(false);
    // A look-alike host name is not loopback.
    expect(isLocalPostgresUrl("postgresql://u:p@localhost.example.com/db")).toBe(false);
  });
});

describe("mongoHosts / isLocalMongoUri (migration and rollback tools)", () => {
  it("extracts hosts without credentials or ports", () => {
    expect(mongoHosts(REMOTE_STD)).toEqual(["db1.example.com", "db2.example.com"]);
    expect(mongoHosts("mongodb://[::1]:27017/x")).toEqual(["[::1]"]);
    expect(mongoHosts("not a uri")).toEqual([]);
  });

  it("treats only loopback hosts as local, and SRV never", () => {
    expect(isLocalMongoUri(LOCAL)).toBe(true);
    expect(isLocalMongoUri("mongodb://127.0.0.1:27017,db.example.com:27017")).toBe(false);
    expect(isLocalMongoUri(REMOTE_SRV)).toBe(false);
    expect(isLocalMongoUri("mongodb+srv://localhost")).toBe(false);
    expect(isLocalMongoUri("mongodb://localhost.example.com:27017")).toBe(false);
  });
});

describe("assertSafeDevDatabase", () => {
  it("refuses a remote server with the production database name", () => {
    expect(() => assertSafeDevDatabase({ DATABASE_URL: REMOTE_PG })).toThrow(UnsafeDatabaseError);
    expect(() => assertSafeDevDatabase({ DATABASE_URL: REMOTE_PG })).toThrow(/production/);
  });

  it("never prints the connection string", () => {
    try {
      assertSafeDevDatabase({ DATABASE_URL: REMOTE_PG });
      throw new Error("expected a refusal");
    } catch (err) {
      expect((err as Error).message).not.toContain("fake-password");
      expect((err as Error).message).not.toContain("example.net");
    }
  });

  it("allows local databases, other database names, an explicit opt-in, and Vercel", () => {
    expect(() => assertSafeDevDatabase({ DATABASE_URL: LOCAL_PG })).not.toThrow();
    expect(() => assertSafeDevDatabase({ DATABASE_URL: REMOTE_PG_DEV })).not.toThrow();
    expect(() =>
      assertSafeDevDatabase({ DATABASE_URL: REMOTE_PG, ALLOW_PRODUCTION_DB: "1" }),
    ).not.toThrow();
    expect(() => assertSafeDevDatabase({ DATABASE_URL: REMOTE_PG, VERCEL: "1" })).not.toThrow();
    expect(() => assertSafeDevDatabase({})).not.toThrow();
  });
});

describe("assertSafeTestDatabase", () => {
  it("allows only a local test database unless explicitly allowed", () => {
    expect(() => assertSafeTestDatabase({ TEST_DATABASE_URL: LOCAL_PG })).not.toThrow();
    expect(() => assertSafeTestDatabase({})).not.toThrow();
    expect(() => assertSafeTestDatabase({ TEST_DATABASE_URL: REMOTE_PG_DEV })).toThrow(
      UnsafeDatabaseError,
    );
    expect(() =>
      assertSafeTestDatabase({ TEST_DATABASE_URL: REMOTE_PG_DEV, ALLOW_REMOTE_TEST_DB: "1" }),
    ).not.toThrow();
    expect(() =>
      assertSafeTestDatabase({ TEST_DATABASE_URL: REMOTE_PG_DEV, ALLOW_REMOTE_TEST_DB: "0" }),
    ).toThrow(UnsafeDatabaseError);
  });
});
