/**
 * MongoDB backups — kept for the MongoDB database while it remains the rollback option
 * during the PostgreSQL migration (see server/lib/backup.ts for PostgreSQL). Remove once
 * the migration is confirmed and MongoDB is retired.
 *
 * Logical backups of the CampusCart MongoDB database (Atlas Free clusters have no
 * automatic backups):
 *
 *   createBackup  — every collection as gzipped canonical-EJSON lines (one document
 *                   per line, all BSON types preserved), plus manifest.json with
 *                   counts, SHA-256 checksums, collection options and indexes.
 *                   Optionally encrypted (AES-256-GCM, key from a passphrase via scrypt).
 *   verifyBackup  — checks every checksum, decrypts/decompresses and re-counts. No database.
 *   restoreBackup — loads a verified backup into an EMPTY, non-production database
 *                   only. It never writes over existing data.
 *
 * The backup itself only reads (listCollections, listIndexes, find).
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, open, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { StringDecoder } from "node:string_decoder";
import { createGunzip, createGzip } from "node:zlib";
import { BSON, type ClientSession, type Db, type Document, type MongoClient } from "mongodb";
import { PRODUCTION_DB_NAME } from "./prisma";

const { EJSON } = BSON;

export const BACKUP_FORMAT = "campuscart-backup/1";
export const MANIFEST_FILE = "manifest.json";

/**
 * Left out unless asked for: live session tokens, one-time verification tokens and
 * rate-limit counters. None is needed after a restore (people sign in again).
 */
export const DEFAULT_EXCLUDED = ["session", "verification", "rateLimit", "api_rate_limits"];

export const MIN_PASSPHRASE_LENGTH = 16;
const MAGIC = Buffer.from("CCBK1\0", "latin1");
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KDF = { name: "scrypt" as const, N: 2 ** 15, r: 8, p: 1 };

export interface BackupCollection {
  name: string;
  file: string;
  count: number;
  /** SHA-256 of the file exactly as written (after gzip and encryption). */
  sha256: string;
  options: Document;
  indexes: Document[];
}

export interface BackupManifest {
  format: typeof BACKUP_FORMAT;
  created_at: string;
  database: string;
  /** "snapshot": every collection read at one point in time; otherwise per collection. */
  consistency: "snapshot" | "per-collection";
  encrypted: boolean;
  kdf: { name: "scrypt"; salt: string; N: number; r: number; p: number } | null;
  excluded: string[];
  collections: BackupCollection[];
}

export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BackupError";
  }
}

function deriveKey(passphrase: string, kdf: NonNullable<BackupManifest["kdf"]>): Buffer {
  return scryptSync(passphrase, Buffer.from(kdf.salt, "base64"), 32, {
    N: kdf.N,
    r: kdf.r,
    p: kdf.p,
    maxmem: 256 * kdf.N * kdf.r,
  });
}

function checkPassphrase(passphrase: string | undefined): string {
  if (!passphrase || passphrase.length < MIN_PASSPHRASE_LENGTH)
    throw new BackupError(
      `The backup passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`,
    );
  return passphrase;
}

/** Binds each encrypted file to its collection, so files can't be swapped around. */
const aadFor = (collection: string) => Buffer.from(`${BACKUP_FORMAT}:${collection}`, "utf8");

/** Pass-through stage that hashes everything written to the file. */
function hashTap(hash: ReturnType<typeof createHash>): Transform {
  return new Transform({
    transform(chunk: Buffer, _enc, done) {
      hash.update(chunk);
      done(null, chunk);
    },
  });
}

async function* toLines(source: AsyncIterable<Buffer | string>): AsyncGenerator<string> {
  const decoder = new StringDecoder("utf8");
  let rest = "";
  for await (const chunk of source) {
    rest += typeof chunk === "string" ? chunk : decoder.write(chunk);
    let i: number;
    while ((i = rest.indexOf("\n")) >= 0) {
      yield rest.slice(0, i);
      rest = rest.slice(i + 1);
    }
  }
  rest += decoder.end();
  if (rest) yield rest;
}

// ---- Backup ----------------------------------------------------------------------------

export interface CreateBackupOptions {
  /** Encrypt with this passphrase (min. 16 characters). Omit only for local test data. */
  passphrase?: string;
  /** Collections to leave out; defaults to DEFAULT_EXCLUDED. */
  exclude?: string[];
  log?: (line: string) => void;
}

export async function createBackup(
  client: MongoClient,
  dbName: string,
  outDir: string,
  opts: CreateBackupOptions = {},
): Promise<BackupManifest> {
  const log = opts.log ?? (() => {});
  const exclude = new Set(opts.exclude ?? DEFAULT_EXCLUDED);
  const encrypted = opts.passphrase !== undefined;
  const kdf = encrypted ? { ...KDF, salt: randomBytes(16).toString("base64") } : null;
  const key = kdf ? deriveKey(checkPassphrase(opts.passphrase), kdf) : null;

  await mkdir(outDir, { recursive: true });
  if ((await readdir(outDir)).length > 0)
    throw new BackupError(`The output folder must be empty: ${outDir}`);

  const db = client.db(dbName);
  let consistency: BackupManifest["consistency"] = "snapshot";
  let collections: BackupCollection[];
  // A snapshot session reads every collection at one point in time. Where the
  // server can't do that, start again with ordinary reads (per collection).
  const session = client.startSession({ snapshot: true });
  try {
    collections = await dumpCollections(db, outDir, exclude, key, session, log);
  } catch (err) {
    log(`  note   snapshot reads unavailable (${errorText(err)}); reading per collection`);
    for (const f of await readdir(outDir)) await rm(path.join(outDir, f));
    consistency = "per-collection";
    collections = await dumpCollections(db, outDir, exclude, key, undefined, log);
  } finally {
    await session.endSession();
  }

  const manifest: BackupManifest = {
    format: BACKUP_FORMAT,
    created_at: new Date().toISOString(),
    database: dbName,
    consistency,
    encrypted,
    kdf,
    excluded: [...exclude].sort(),
    collections,
  };
  await writeFile(
    path.join(outDir, MANIFEST_FILE),
    // Relaxed EJSON: readable numbers; documents themselves stay canonical (exact types).
    `${EJSON.stringify(manifest as unknown as Document, undefined, 2, { relaxed: true })}\n`,
  );
  return manifest;
}

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

async function dumpCollections(
  db: Db,
  outDir: string,
  exclude: Set<string>,
  key: Buffer | null,
  session: ClientSession | undefined,
  log: (line: string) => void,
): Promise<BackupCollection[]> {
  const infos = (await db.listCollections({}, { nameOnly: false }).toArray())
    .filter((c) => c.type === "collection" && !c.name.startsWith("system."))
    .sort((a, b) => a.name.localeCompare(b.name));
  const out: BackupCollection[] = [];
  for (const info of infos) {
    if (exclude.has(info.name)) {
      log(`  skip   ${info.name} (excluded)`);
      continue;
    }
    const coll = db.collection(info.name);
    const indexes = (await coll.listIndexes().toArray()).filter((ix) => ix["name"] !== "_id_");
    const file = `${info.name.replace(/[^A-Za-z0-9_.-]/g, "_")}.ndjson.gz`;
    const hash = createHash("sha256");
    let count = 0;
    const cursor = coll.find({}, { session, sort: { _id: 1 } });
    const lines = Readable.from(
      (async function* () {
        for await (const doc of cursor) {
          count += 1;
          yield `${EJSON.stringify(doc, { relaxed: false })}\n`;
        }
      })(),
    );
    const target = createWriteStream(path.join(outDir, file));
    if (!key) {
      await pipeline(lines, createGzip(), hashTap(hash), target);
    } else {
      const iv = randomBytes(IV_BYTES);
      const cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(aadFor(info.name));
      await pipeline(
        lines,
        createGzip(),
        cipher,
        async function* (source: AsyncIterable<Buffer>) {
          yield Buffer.concat([MAGIC, iv]);
          for await (const chunk of source) yield chunk;
          yield cipher.getAuthTag();
        },
        hashTap(hash),
        target,
      );
    }
    out.push({
      name: info.name,
      file,
      count,
      sha256: hash.digest("hex"),
      options: info.options ?? {},
      indexes,
    });
    log(`  saved  ${info.name}: ${count} document${count === 1 ? "" : "s"}`);
  }
  return out;
}

// ---- Reading -------------------------------------------------------------------------

export async function readManifest(dir: string): Promise<BackupManifest> {
  let raw: string;
  try {
    raw = await readFile(path.join(dir, MANIFEST_FILE), "utf8");
  } catch {
    throw new BackupError(`No ${MANIFEST_FILE} in ${dir}`);
  }
  const manifest = EJSON.parse(raw, { relaxed: true }) as unknown as BackupManifest;
  if (manifest.format !== BACKUP_FORMAT)
    throw new BackupError(`Unknown backup format: ${String(manifest.format)}`);
  return manifest;
}

async function fileSha256(file: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

/** Stream the documents of one collection file (decrypting and decompressing). */
async function readDocuments(
  dir: string,
  manifest: BackupManifest,
  entry: BackupCollection,
  key: Buffer | null,
  onDocument: (doc: Document) => Promise<void> | void,
): Promise<number> {
  const file = path.join(dir, entry.file);
  let count = 0;
  const consume = async (source: AsyncIterable<Buffer>) => {
    for await (const line of toLines(source)) {
      if (!line) continue;
      await onDocument(EJSON.parse(line, { relaxed: false }) as Document);
      count += 1;
    }
  };

  if (!manifest.encrypted) {
    await pipeline(createReadStream(file), createGunzip(), consume);
    return count;
  }
  if (!key) throw new BackupError("This backup is encrypted: a passphrase is required.");
  const { size } = await stat(file);
  if (size < MAGIC.length + IV_BYTES + TAG_BYTES)
    throw new BackupError(`${entry.file} is too short to be an encrypted backup file`);
  const handle = await open(file, "r");
  const head = Buffer.alloc(MAGIC.length + IV_BYTES);
  const tag = Buffer.alloc(TAG_BYTES);
  try {
    await handle.read(head, 0, head.length, 0);
    await handle.read(tag, 0, TAG_BYTES, size - TAG_BYTES);
  } finally {
    await handle.close();
  }
  if (!head.subarray(0, MAGIC.length).equals(MAGIC))
    throw new BackupError(`${entry.file} is not a CampusCart encrypted backup file`);
  const decipher = createDecipheriv("aes-256-gcm", key, head.subarray(MAGIC.length))
    .setAAD(aadFor(entry.name))
    .setAuthTag(tag);
  const body = createReadStream(file, { start: head.length, end: size - TAG_BYTES - 1 });
  try {
    await pipeline(body, decipher, createGunzip(), consume);
  } catch (err) {
    if (/auth|unable to authenticate/i.test((err as Error).message))
      throw new BackupError(
        `${entry.file} could not be decrypted: wrong passphrase, or the file was modified.`,
      );
    throw err;
  }
  return count;
}

// ---- Verify ----------------------------------------------------------------------------

export interface VerifyResult {
  ok: boolean;
  problems: string[];
  collections: number;
  documents: number;
}

export async function verifyBackup(
  dir: string,
  opts: { passphrase?: string } = {},
): Promise<VerifyResult> {
  const manifest = await readManifest(dir);
  const key =
    manifest.encrypted && manifest.kdf && opts.passphrase !== undefined
      ? deriveKey(checkPassphrase(opts.passphrase), manifest.kdf)
      : null;
  if (manifest.encrypted && !key)
    throw new BackupError("This backup is encrypted: set BACKUP_PASSPHRASE to verify it.");

  const problems: string[] = [];
  let documents = 0;
  for (const entry of manifest.collections) {
    const file = path.join(dir, entry.file);
    let sha: string;
    try {
      sha = await fileSha256(file);
    } catch {
      problems.push(`${entry.name}: file ${entry.file} is missing`);
      continue;
    }
    if (sha !== entry.sha256) {
      problems.push(`${entry.name}: checksum mismatch (the file was changed or damaged)`);
      continue;
    }
    try {
      const n = await readDocuments(dir, manifest, entry, key, () => {});
      if (n !== entry.count)
        problems.push(`${entry.name}: ${n} documents, manifest says ${entry.count}`);
      documents += n;
    } catch (err) {
      problems.push(`${entry.name}: ${(err as Error).message}`);
    }
  }
  return {
    ok: problems.length === 0,
    problems,
    collections: manifest.collections.length,
    documents,
  };
}

// ---- Restore ---------------------------------------------------------------------------

export interface RestoreResult {
  collections: number;
  documents: number;
}

/** Refuses the production database name and any database that already has collections. */
export async function assertRestoreTarget(target: Db): Promise<void> {
  if (target.databaseName.toLowerCase() === PRODUCTION_DB_NAME)
    throw new BackupError(
      `Refusing to restore into "${target.databaseName}" (the production database name). Restore into a new database instead.`,
    );
  const existing = (await target.listCollections({}, { nameOnly: true }).toArray()).filter(
    (c) => !c.name.startsWith("system."),
  );
  if (existing.length > 0)
    throw new BackupError(
      `Refusing to restore into "${target.databaseName}": it already has ${existing.length} collection(s). Restores only go into an empty database.`,
    );
}

export async function restoreBackup(
  dir: string,
  target: Db,
  opts: { passphrase?: string; log?: (line: string) => void } = {},
): Promise<RestoreResult> {
  const log = opts.log ?? (() => {});
  await assertRestoreTarget(target);
  const check = await verifyBackup(dir, opts);
  if (!check.ok)
    throw new BackupError(`The backup failed verification:\n  - ${check.problems.join("\n  - ")}`);

  const manifest = await readManifest(dir);
  const key =
    manifest.encrypted && manifest.kdf ? deriveKey(opts.passphrase ?? "", manifest.kdf) : null;
  let documents = 0;
  for (const entry of manifest.collections) {
    const coll = await target.createCollection(entry.name, entry.options);
    let batch: Document[] = [];
    const flush = async () => {
      if (batch.length === 0) return;
      // Documents come from the database itself: keep them exactly as they were,
      // even ones written before a validator existed.
      await coll.insertMany(batch, { ordered: true, bypassDocumentValidation: true });
      batch = [];
    };
    const n = await readDocuments(dir, manifest, entry, key, async (doc) => {
      batch.push(doc);
      if (batch.length >= 500) await flush();
    });
    await flush();
    if (entry.indexes.length > 0)
      await coll.createIndexes(entry.indexes.map(({ v: _v, ns: _ns, ...spec }) => spec as never));
    const stored = await coll.countDocuments();
    if (stored !== entry.count)
      throw new BackupError(`${entry.name}: restored ${stored} documents, expected ${entry.count}`);
    documents += n;
    log(`  restored ${entry.name}: ${n}`);
  }
  return { collections: manifest.collections.length, documents };
}
