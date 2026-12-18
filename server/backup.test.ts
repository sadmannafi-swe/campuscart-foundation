/**
 * PostgreSQL backup → verify → restore round trip (local server, TEST_DATABASE_URL),
 * plain and encrypted, plus the refusals (non-empty, unmigrated or production-named
 * target, tampered files, wrong passphrase).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import pg from "pg";
import {
  assertRestoreName,
  BackupError,
  createBackup,
  readManifest,
  restoreBackup,
  verifyBackup,
} from "./lib/backup";
import {
  adminClient,
  createDatabaseFrom,
  dropDatabase,
  openTestDatabase,
  TEMPLATE_DB,
  TEST_DB,
  withDatabase,
  type TestDatabase,
} from "./testing/pgTestDb";

const PASS = "correct horse battery staple";
const stamp = `${Date.now().toString(36)}_${process.pid}`;

describe.skipIf(!TEST_DB)("PostgreSQL backup and restore", () => {
  let t: TestDatabase;
  let src: pg.Client;
  const clients: pg.Client[] = [];
  const dbs: string[] = [];
  const dirs: string[] = [];

  const tempDir = async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "cc-pg-backup-"));
    dirs.push(dir);
    return dir;
  };
  /** A new database: migrated (from the test template) unless `empty`. */
  async function target(label: string, empty = false): Promise<pg.Client> {
    const name = `cc_test_restore_${label}_${stamp}`;
    dbs.push(name);
    if (empty) {
      const admin = adminClient();
      await admin.connect();
      await admin.query(`CREATE DATABASE "${name}"`);
      await admin.end();
    } else {
      await createDatabaseFrom(TEMPLATE_DB, name);
    }
    const c = new pg.Client({ connectionString: withDatabase(TEST_DB!, name) });
    await c.connect();
    clients.push(c);
    return c;
  }

  /** Every row of every table, as PostgreSQL renders it, in primary-key order. */
  async function snapshot(c: pg.Client, tables: string[]) {
    const out: Record<string, string[]> = {};
    await c.query("SET TimeZone = 'UTC'");
    for (const table of tables) {
      const { rows } = await c.query<{ j: string }>(
        `SELECT row_to_json(r)::text AS j FROM "${table}" r ORDER BY 1`,
      );
      out[table] = rows.map((r) => r.j).sort();
    }
    return out;
  }

  beforeAll(async () => {
    t = await openTestDatabase("backupsrc");
    src = new pg.Client({ connectionString: t.url });
    await src.connect();
    await src.query(`
      INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt", role, phone)
      VALUES ('6b253a5d9c290ab5934834e1', 'বই বিক্রেতা (Bangla)', 'a@example.com', true,
              '2026-12-01 10:00:00.123+00', '2026-12-01 10:00:00.123+00', 'admin', '01700000000'),
             ('6b253a5d9c290ab5934834e2', 'Quote "it" \\ back', 'b@example.com', false,
              '2026-12-02 11:00:00+00', '2026-12-02 11:00:00+00', NULL, NULL);
      INSERT INTO account (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
      VALUES ('acc1', '6b253a5d9c290ab5934834e1', 'credential', '6b253a5d9c290ab5934834e1',
              'deadbeef:0123456789abcdef', now(), now());
      INSERT INTO session (id, "expiresAt", token, "createdAt", "updatedAt", "userId")
      VALUES ('s1', now() + interval '1 day', 'fake-session-token', now(), now(), '6b253a5d9c290ab5934834e1');
      INSERT INTO sellers (id, user_id, university_slug, full_name, email, phone, department, batch, status, created_at, updated_at)
      VALUES ('seller-1', '6b253a5d9c290ab5934834e1', 'diu', 'Seller', 's@example.com', '', 'CSE', '61', 'approved', now(), now());
      INSERT INTO stores (id, seller_id, user_id, university_slug, name, description, category, contact_number, status, created_at, updated_at)
      VALUES ('store-1', 'seller-1', '6b253a5d9c290ab5934834e1', 'diu', 'Store', '', 'books', '', 'approved', now(), now());
      INSERT INTO products (id, store_id, user_id, university_slug, name, category, price, original_price, condition, description, in_stock, is_active, variant_options, size_chart, created_at, updated_at)
      VALUES ('p1', 'store-1', '6b253a5d9c290ab5934834e1', 'diu', 'Calculus', 'books', 1250.50, 1300.03, 'used', E'line1\\nline2', true, true,
              '{"Size": ["S", "M"], "nested": {"n": 9007199254740993, "f": 0.1}}', NULL, now(), now());
      INSERT INTO product_variants (id, product_id, position, options, price, stock)
      VALUES ('v1', 'p1', 0, '{"Size": "S"}', 1250.5, 3), ('v2', 'p1', 1, '{"Size": "M"}', NULL, 0);
      INSERT INTO "rateLimit" (id, key, count, "lastRequest") VALUES ('rl1', 'k', 1, 9007199254740993);
      INSERT INTO notifications (id, user_id, audience, kind, title, body, created_at)
      SELECT 'n' || i, '6b253a5d9c290ab5934834e1', 'buyer', 'order_status', 'T' || i, '', now()
        FROM generate_series(1, 1234) AS i;`);
  });

  afterAll(async () => {
    for (const c of clients) await c.end().catch(() => {});
    await src?.end();
    for (const name of dbs) await dropDatabase(name);
    await t?.drop();
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  });

  it("backs up, verifies and restores an exact copy (unencrypted)", async () => {
    const dir = await tempDir();
    const manifest = await createBackup(src, dir);
    expect(manifest.encrypted).toBe(false);
    expect(manifest.consistency).toBe("snapshot");
    expect(manifest.migrations.length).toBeGreaterThan(0);
    const names = manifest.tables.map((c) => c.name);
    // Session tokens and rate-limit counters are left out by default; so is Prisma's history.
    expect(names).not.toContain("session");
    expect(names).not.toContain("rateLimit");
    expect(names).not.toContain("_prisma_migrations");
    expect(names).toEqual(expect.arrayContaining(["user", "account", "products", "notifications"]));
    expect(manifest.tables.find((c) => c.name === "notifications")?.count).toBe(1234);
    expect(await readdir(dir)).toEqual(
      expect.arrayContaining(["manifest.json", "user.jsonl.gz", "products.jsonl.gz"]),
    );
    expect(await verifyBackup(dir)).toMatchObject({ ok: true, problems: [] });

    const dst = await target("plain");
    const result = await restoreBackup(dir, dst);
    expect(result.tables).toBe(names.length);
    expect(await snapshot(dst, names)).toEqual(await snapshot(src, names));
    // A restored account still signs in: the password hash is byte-for-byte the same.
    const { rows } = await dst.query(`SELECT password FROM account WHERE id = 'acc1'`);
    expect(rows[0].password).toBe("deadbeef:0123456789abcdef");
  });

  it("can include every table, BIGINT values exactly", async () => {
    const dir = await tempDir();
    const manifest = await createBackup(src, dir, { exclude: [] });
    const names = manifest.tables.map((c) => c.name);
    expect(names).toEqual(expect.arrayContaining(["session", "rateLimit"]));
    const dst = await target("all");
    await restoreBackup(dir, dst);
    const { rows } = await dst.query(`SELECT "lastRequest"::text AS v FROM "rateLimit"`);
    expect(rows).toEqual([{ v: "9007199254740993" }]);
    expect(await snapshot(dst, names)).toEqual(await snapshot(src, names));
  });

  it("encrypts: no readable data at rest, wrong passphrase refused, right one restores", async () => {
    const dir = await tempDir();
    const manifest = await createBackup(src, dir, { passphrase: PASS });
    expect(manifest.encrypted).toBe(true);
    for (const f of (await readdir(dir)).filter((n) => n.endsWith(".gz"))) {
      const raw = await readFile(path.join(dir, f));
      expect(raw.toString("latin1")).not.toContain("example.com");
      expect(() => gunzipSync(raw)).toThrow();
    }
    await expect(verifyBackup(dir)).rejects.toThrow(/encrypted/);
    await expect(
      verifyBackup(dir, { passphrase: "a wrong but long passphrase" }),
    ).resolves.toMatchObject({ ok: false });
    const dst = await target("enc");
    await expect(
      restoreBackup(dir, dst, { passphrase: "a wrong but long passphrase" }),
    ).rejects.toThrow(BackupError);
    // Nothing was written by the refused attempt.
    expect((await dst.query(`SELECT count(*)::int AS n FROM "user"`)).rows[0].n).toBe(0);
    await restoreBackup(dir, dst, { passphrase: PASS });
    const names = manifest.tables.map((c) => c.name);
    expect(await snapshot(dst, names)).toEqual(await snapshot(src, names));
  });

  it("rejects short passphrases", async () => {
    await expect(createBackup(src, await tempDir(), { passphrase: "short" })).rejects.toThrow(
      /at least 16/,
    );
  });

  it("detects a modified file and refuses to restore it", async () => {
    const dir = await tempDir();
    await createBackup(src, dir);
    const file = path.join(dir, "products.jsonl.gz");
    const bytes = await readFile(file);
    bytes[bytes.length - 5] = bytes[bytes.length - 5]! ^ 0xff;
    await writeFile(file, bytes);
    const check = await verifyBackup(dir);
    expect(check.ok).toBe(false);
    expect(check.problems.join("\n")).toMatch(/products: checksum mismatch/);
    const dst = await target("tampered");
    await expect(restoreBackup(dir, dst)).rejects.toThrow(/failed verification/);
  });

  it("never restores into a database that has data, has no schema, or has the production name", async () => {
    const dir = await tempDir();
    await createBackup(src, dir);
    await expect(restoreBackup(dir, src)).rejects.toThrow(/already have data/);
    await expect(restoreBackup(dir, await target("bare", true))).rejects.toThrow(/no schema yet/);
    expect(() => assertRestoreName("campuscart")).toThrow(/production database name/);
    expect(() => assertRestoreName("CampusCart")).toThrow(/production database name/);
    expect(() => assertRestoreName("campuscart_restore_test")).not.toThrow();
  });

  it("refuses a non-empty output folder and reads the manifest back", async () => {
    const dir = await tempDir();
    await writeFile(path.join(dir, "stray.txt"), "x");
    await expect(createBackup(src, dir)).rejects.toThrow(/must be empty/);
    const ok = await tempDir();
    await createBackup(src, ok);
    const manifest = await readManifest(ok);
    expect(manifest.format).toBe("campuscart-pg-backup/1");
    expect(manifest.database).toBe(t.name);
    expect(JSON.stringify(manifest)).not.toContain("example.com");
  });
});
