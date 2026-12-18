/**
 * Backup → verify → restore round trip on the local replica set, plain and
 * encrypted, plus the refusals (non-empty or production-named target, tampered
 * files, wrong passphrase). Run with
 * TEST_MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0 — skipped otherwise.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { BSON, Decimal128, Long, MongoClient, ObjectId, type Db } from "mongodb";
import {
  BackupError,
  createBackup,
  readManifest,
  restoreBackup,
  verifyBackup,
} from "./lib/mongoBackup";

const MONGO = process.env["TEST_MONGODB_URI"];
const PASS = "correct horse battery staple";
const stamp = Date.now();

const canon = (docs: unknown[]) =>
  docs.map((d) => BSON.EJSON.stringify(d as BSON.Document, { relaxed: false }));

describe.skipIf(!MONGO)("database backup and restore", () => {
  let client: MongoClient;
  let src: Db;
  const dbs: string[] = [];
  const dirs: string[] = [];
  const dbName = (label: string) => {
    const name = `cc_test_backup_${label}_${stamp}`;
    dbs.push(name);
    return name;
  };
  const tempDir = async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "cc-backup-"));
    dirs.push(dir);
    return dir;
  };

  async function expectSameData(a: Db, b: Db, names: string[]) {
    for (const name of names) {
      const [left, right] = await Promise.all([
        a.collection(name).find().sort({ _id: 1 }).toArray(),
        b.collection(name).find().sort({ _id: 1 }).toArray(),
      ]);
      expect(canon(right)).toEqual(canon(left));
      const ix = async (d: Db) =>
        (await d.collection(name).listIndexes().toArray())
          .map(({ v: _v, ns: _ns, ...rest }) => rest)
          .sort((x, y) => String(x["name"]).localeCompare(String(y["name"])));
      expect(await ix(b)).toEqual(await ix(a));
    }
    const opts = async (d: Db) =>
      Object.fromEntries(
        (await d.listCollections({}, { nameOnly: false }).toArray()).map((c) => [
          c.name,
          c.options ?? {},
        ]),
      );
    const [oa, ob] = await Promise.all([opts(a), opts(b)]);
    for (const name of names) expect(ob[name]).toEqual(oa[name]);
  }

  beforeAll(async () => {
    client = new MongoClient(MONGO!);
    await client.connect();
    src = client.db(dbName("src"));

    await src.createCollection("orders", {
      validator: { $jsonSchema: { bsonType: "object", required: ["status"] } },
      validationLevel: "moderate",
    });
    await src.collection("orders").insertMany([
      {
        _id: "0f1c2d3e-0000-4000-8000-000000000001" as never,
        status: "delivered",
        subtotal: 1200, // int32
        total: 1250.5, // double
        fee: Decimal128.fromString("60.03"),
        big: Long.fromString("9007199254740993"),
        delivered_at: new Date("2027-01-05T10:00:00Z"),
        items: [{ name: "বই (Bangla book)", qty: 2, tags: ["used", null] }],
        note: "",
        flags: { paid: true },
      },
      {
        _id: "0f1c2d3e-0000-4000-8000-000000000002" as never,
        status: "cancelled",
        subtotal: 0,
        refunded_amount: null,
      },
    ]);
    await src.collection("orders").createIndexes([
      { key: { store_id: 1, created_at: -1 }, name: "store_created" },
      { key: { trx: 1 }, name: "trx_unique", unique: true, sparse: true },
      {
        key: { status: 1 },
        name: "open_only",
        partialFilterExpression: { status: "confirmed" },
      },
    ]);
    // Written before the validator existed: must survive the restore unchanged.
    await src.collection("orders").insertOne(
      { _id: "legacy-no-status" as never, old: true },
      {
        bypassDocumentValidation: true,
      },
    );

    await src.collection("user").insertMany([
      { _id: new ObjectId(), email: "a@example.com", role: "admin", createdAt: new Date() },
      { _id: new ObjectId(), email: "b@example.com", role: "user", createdAt: new Date() },
    ]);
    await src
      .collection("api_rate_limits")
      .createIndex({ expires_at: 1 }, { expireAfterSeconds: 0, name: "ttl" });
    await src.collection("api_rate_limits").insertOne({ _id: "k" as never, count: 1 });
    await src.collection("session").insertOne({ token: "fake-session-token", userId: "x" });
    // More than one insert batch (500).
    await src
      .collection("messages")
      .insertMany(Array.from({ length: 1234 }, (_, i) => ({ _id: `m${i}` as never, n: i })));
  });

  afterAll(async () => {
    for (const name of dbs) await client.db(name).dropDatabase();
    await client.close();
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  });

  it("backs up, verifies and restores an exact copy (unencrypted)", async () => {
    const dir = await tempDir();
    const manifest = await createBackup(client, src.databaseName, dir);
    expect(manifest.encrypted).toBe(false);
    expect(manifest.consistency).toBe("snapshot");
    const names = manifest.collections.map((c) => c.name);
    // Session tokens and rate-limit counters are left out by default.
    expect(names).toEqual(["messages", "orders", "user"]);
    expect(manifest.collections.find((c) => c.name === "messages")?.count).toBe(1234);
    expect(await readdir(dir)).toEqual(
      expect.arrayContaining(["manifest.json", "orders.ndjson.gz", "messages.ndjson.gz"]),
    );

    const check = await verifyBackup(dir);
    expect(check).toMatchObject({ ok: true, problems: [], collections: 3, documents: 1239 });

    const dst = client.db(dbName("plain"));
    const result = await restoreBackup(dir, dst);
    expect(result).toEqual({ collections: 3, documents: 1239 });
    await expectSameData(src, dst, names);
    expect(await dst.listCollections({ name: "session" }).toArray()).toHaveLength(0);
  });

  it("encrypts: no readable data at rest, wrong passphrase refused, right one restores", async () => {
    const dir = await tempDir();
    const manifest = await createBackup(client, src.databaseName, dir, {
      passphrase: PASS,
      exclude: ["session"], // keep the TTL collection this time
    });
    expect(manifest.encrypted).toBe(true);
    expect(manifest.kdf?.name).toBe("scrypt");

    const raw = await readFile(path.join(dir, "orders.ndjson.gz"));
    expect(raw.includes(Buffer.from("delivered"))).toBe(false);
    expect(() => gunzipSync(raw)).toThrow();

    await expect(verifyBackup(dir)).rejects.toThrow(/encrypted/);
    const wrong = await verifyBackup(dir, { passphrase: "a wrong but long passphrase" });
    expect(wrong.ok).toBe(false);
    expect(wrong.problems.join("\n")).toMatch(/wrong passphrase/);

    const dst = client.db(dbName("enc"));
    await expect(
      restoreBackup(dir, dst, { passphrase: "a wrong but long passphrase" }),
    ).rejects.toThrow(BackupError);
    expect(await dst.listCollections().toArray()).toHaveLength(0);

    await restoreBackup(dir, dst, { passphrase: PASS });
    await expectSameData(src, dst, ["api_rate_limits", "messages", "orders", "user"]);
  });

  it("rejects short passphrases", async () => {
    await expect(
      createBackup(client, src.databaseName, await tempDir(), { passphrase: "short" }),
    ).rejects.toThrow(/at least 16/);
  });

  it("detects a modified file and refuses to restore it", async () => {
    const dir = await tempDir();
    await createBackup(client, src.databaseName, dir);
    const file = path.join(dir, "orders.ndjson.gz");
    const bytes = await readFile(file);
    bytes[bytes.length - 5] = (bytes[bytes.length - 5] ?? 0) ^ 0xff;
    await writeFile(file, bytes);

    const check = await verifyBackup(dir);
    expect(check.ok).toBe(false);
    expect(check.problems[0]).toMatch(/orders: checksum mismatch/);
    await expect(restoreBackup(dir, client.db(dbName("tampered")))).rejects.toThrow(
      /failed verification/,
    );
  });

  it("never restores into a database that has data, or into the production name", async () => {
    const dir = await tempDir();
    await createBackup(client, src.databaseName, dir);

    await expect(restoreBackup(dir, src)).rejects.toThrow(/already has/);
    const before = await src.collection("messages").countDocuments();
    expect(before).toBe(1234);

    await expect(restoreBackup(dir, client.db("campuscart"))).rejects.toThrow(
      /production database name/,
    );
    await expect(restoreBackup(dir, client.db("CampusCart"))).rejects.toThrow(
      /production database name/,
    );
  });

  it("refuses a non-empty output folder and reads the manifest back", async () => {
    const dir = await tempDir();
    await writeFile(path.join(dir, "something.txt"), "x");
    await expect(createBackup(client, src.databaseName, dir)).rejects.toThrow(/must be empty/);

    const ok = await tempDir();
    await createBackup(client, src.databaseName, ok);
    const manifest = await readManifest(ok);
    expect(manifest.database).toBe(src.databaseName);
    expect(manifest.excluded).toEqual(["api_rate_limits", "rateLimit", "session", "verification"]);
  });
});
