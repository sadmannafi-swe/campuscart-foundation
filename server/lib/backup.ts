/**
 * Logical backups of the CampusCart PostgreSQL database (independent of the provider's
 * own point-in-time restore, which on Neon's free plan only reaches back a short while):
 *
 *   createBackup  — every table as gzipped JSON lines (one row per line, exactly as
 *                   PostgreSQL renders it with row_to_json: numerics, timestamps and JSON
 *                   kept verbatim), plus manifest.json with row counts, SHA-256 checksums,
 *                   columns and the applied schema migrations. All tables are read in one
 *                   REPEATABLE READ, READ ONLY transaction: a consistent snapshot.
 *                   Optionally encrypted (AES-256-GCM, key from a passphrase via scrypt).
 *   verifyBackup  — checks every checksum, decrypts/decompresses and re-counts. No database.
 *   restoreBackup — loads a verified backup into an EMPTY, migrated, non-production
 *                   database only, in a single transaction (all or nothing). It never
 *                   writes over existing data.
 *
 * The backup itself only reads. MongoDB backups (the rollback database) are in
 * mongoBackup.ts.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, open, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { StringDecoder } from "node:string_decoder";
import { createGunzip, createGzip } from "node:zlib";
import type pg from "pg";
import { PRODUCTION_DB_NAME } from "./prisma";

export const BACKUP_FORMAT = "campuscart-pg-backup/1";
export const MANIFEST_FILE = "manifest.json";

/**
 * Left out unless asked for: live session tokens, one-time verification tokens and
 * rate-limit counters. None is needed after a restore (people sign in again).
 */
export const DEFAULT_EXCLUDED = ["session", "verification", "rateLimit", "api_rate_limits"];

/** Prisma's migration history: the target's own `migrate deploy` writes it. */
const MIGRATIONS_TABLE = "_prisma_migrations";

/**
 * Reference rows the schema migrations insert themselves: a fresh target already has
 * them, so they are merged (identical rows are skipped) instead of requiring emptiness.
 */
const SEEDED_TABLES = new Set(["universities"]);

export const MIN_PASSPHRASE_LENGTH = 16;
const MAGIC = Buffer.from("CCPG1\0", "latin1");
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KDF = { name: "scrypt" as const, N: 2 ** 15, r: 8, p: 1 };
const FETCH_ROWS = 1000;
const INSERT_ROWS = 500;

export interface BackupTable {
  name: string;
  file: string;
  count: number;
  /** SHA-256 of the file exactly as written (after gzip and encryption). */
  sha256: string;
  columns: string[];
}

export interface BackupManifest {
  format: typeof BACKUP_FORMAT;
  created_at: string;
  database: string;
  server_version: string;
  /** Schema migrations applied to the source; the restore target must match. */
  migrations: string[];
  consistency: "snapshot";
  encrypted: boolean;
  kdf: { name: "scrypt"; salt: string; N: number; r: number; p: number } | null;
  excluded: string[];
  tables: BackupTable[];
}

export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BackupError";
  }
}

/** A connected client (a pg.Client or a pool client): backups need one session. */
export type Session = Pick<pg.ClientBase, "query">;

const ident = (name: string) => {
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(name))
    throw new BackupError(`Unexpected table or column name: ${JSON.stringify(name)}`);
  return `"${name}"`;
};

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

/** Binds each encrypted file to its table, so files can't be swapped around. */
const aadFor = (table: string) => Buffer.from(`${BACKUP_FORMAT}:${table}`, "utf8");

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

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

// ---- Catalog ---------------------------------------------------------------------------

/** Base tables of the current schema, by name. */
async function tablesOf(db: Session): Promise<string[]> {
  const { rows } = await db.query<{ name: string }>(
    `SELECT c.relname AS name FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = current_schema() AND c.relkind IN ('r', 'p')
      ORDER BY c.relname`,
  );
  return rows.map((r) => r.name);
}

async function columnsOf(db: Session, table: string): Promise<string[]> {
  const { rows } = await db.query<{ name: string }>(
    `SELECT a.attname AS name FROM pg_attribute a
      WHERE a.attrelid = (quote_ident(current_schema()) || '.' || quote_ident($1))::regclass
        AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = ''
      ORDER BY a.attnum`,
    [table],
  );
  return rows.map((r) => r.name);
}

/** Primary-key columns (for a stable row order), else every column. */
async function orderColumnsOf(db: Session, table: string, columns: string[]): Promise<string[]> {
  const { rows } = await db.query<{ name: string }>(
    `SELECT a.attname AS name
       FROM pg_index ix
       CROSS JOIN LATERAL unnest(ix.indkey) WITH ORDINALITY AS k(attnum, ord)
       JOIN pg_attribute a ON a.attrelid = ix.indrelid AND a.attnum = k.attnum
      WHERE ix.indrelid = (quote_ident(current_schema()) || '.' || quote_ident($1))::regclass
        AND ix.indisprimary
      ORDER BY k.ord`,
    [table],
  );
  return rows.length ? rows.map((r) => r.name) : columns;
}

async function appliedMigrations(db: Session): Promise<string[]> {
  const tables = await tablesOf(db);
  if (!tables.includes(MIGRATIONS_TABLE)) return [];
  const { rows } = await db.query<{ name: string }>(
    `SELECT migration_name AS name FROM ${ident(MIGRATIONS_TABLE)}
      WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
      ORDER BY migration_name`,
  );
  return rows.map((r) => r.name);
}

/** Tables ordered so that every table comes after the tables it references. */
async function dependencyOrder(db: Session, tables: string[]): Promise<string[]> {
  const { rows } = await db.query<{ child: string; parent: string }>(
    `SELECT c.relname AS child, p.relname AS parent
       FROM pg_constraint k
       JOIN pg_class c ON c.oid = k.conrelid
       JOIN pg_class p ON p.oid = k.confrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE k.contype = 'f' AND n.nspname = current_schema()`,
  );
  const wanted = new Set(tables);
  const parents = new Map(tables.map((t) => [t, new Set<string>()]));
  for (const r of rows)
    if (r.child !== r.parent && wanted.has(r.child) && wanted.has(r.parent))
      parents.get(r.child)!.add(r.parent);
  const out: string[] = [];
  const done = new Set<string>();
  while (out.length < tables.length) {
    const ready = tables.filter(
      (t) => !done.has(t) && [...parents.get(t)!].every((p) => done.has(p)),
    );
    if (ready.length === 0) throw new BackupError("Circular foreign keys between tables");
    for (const t of ready) {
      done.add(t);
      out.push(t);
    }
  }
  return out;
}

// ---- Backup ----------------------------------------------------------------------------

export interface CreateBackupOptions {
  /** Encrypt with this passphrase (min. 16 characters). Omit only for local test data. */
  passphrase?: string;
  /** Tables to leave out; defaults to DEFAULT_EXCLUDED. */
  exclude?: string[];
  log?: (line: string) => void;
}

export async function createBackup(
  db: Session,
  outDir: string,
  opts: CreateBackupOptions = {},
): Promise<BackupManifest> {
  const log = opts.log ?? (() => {});
  const exclude = new Set([...(opts.exclude ?? DEFAULT_EXCLUDED), MIGRATIONS_TABLE]);
  const encrypted = opts.passphrase !== undefined;
  const kdf = encrypted ? { ...KDF, salt: randomBytes(16).toString("base64") } : null;
  const key = kdf ? deriveKey(checkPassphrase(opts.passphrase), kdf) : null;

  await mkdir(outDir, { recursive: true });
  if ((await readdir(outDir)).length > 0)
    throw new BackupError(`The output folder must be empty: ${outDir}`);

  // One snapshot for every table; READ ONLY makes any write an error.
  await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ, READ ONLY");
  try {
    // Fixed rendering, independent of the session's settings.
    await db.query("SET LOCAL TimeZone = 'UTC'");
    await db.query("SET LOCAL extra_float_digits = 3");
    await db.query("SET LOCAL DateStyle = 'ISO, YMD'");
    await db.query("SET LOCAL IntervalStyle = 'iso_8601'");
    const {
      rows: [info],
    } = await db.query<{ database: string; version: string }>(
      "SELECT current_database() AS database, current_setting('server_version') AS version",
    );
    const migrations = await appliedMigrations(db);
    const tables: BackupTable[] = [];
    for (const name of await tablesOf(db)) {
      if (exclude.has(name)) {
        if (name !== MIGRATIONS_TABLE) log(`  skip   ${name} (excluded)`);
        continue;
      }
      tables.push(await dumpTable(db, name, outDir, key, log));
    }
    await db.query("COMMIT");

    const manifest: BackupManifest = {
      format: BACKUP_FORMAT,
      created_at: new Date().toISOString(),
      database: info!.database,
      server_version: info!.version,
      migrations,
      consistency: "snapshot",
      encrypted,
      kdf,
      excluded: [...exclude].filter((t) => t !== MIGRATIONS_TABLE).sort(),
      tables,
    };
    await writeFile(path.join(outDir, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`);
    return manifest;
  } catch (err) {
    await db.query("ROLLBACK").catch(() => {});
    for (const f of await readdir(outDir).catch(() => [] as string[]))
      await rm(path.join(outDir, f)).catch(() => {});
    throw err;
  }
}

async function dumpTable(
  db: Session,
  name: string,
  outDir: string,
  key: Buffer | null,
  log: (line: string) => void,
): Promise<BackupTable> {
  const columns = await columnsOf(db, name);
  const order = await orderColumnsOf(db, name, columns);
  const file = `${name}.jsonl.gz`;
  const hash = createHash("sha256");
  let count = 0;
  const cursor = `cc_backup_${createHash("sha1").update(name).digest("hex").slice(0, 12)}`;
  const select = columns.map(ident).join(", ");
  await db.query(
    `DECLARE ${cursor} NO SCROLL CURSOR FOR
       SELECT row_to_json(r)::text AS j
         FROM (SELECT ${select} FROM ${ident(name)} ORDER BY ${order.map(ident).join(", ")}) r`,
  );
  const lines = Readable.from(
    (async function* () {
      for (;;) {
        const { rows } = await db.query<{ j: string }>(`FETCH ${FETCH_ROWS} FROM ${cursor}`);
        if (rows.length === 0) break;
        count += rows.length;
        yield rows.map((r) => `${r.j}\n`).join("");
      }
      await db.query(`CLOSE ${cursor}`);
    })(),
  );
  const target = createWriteStream(path.join(outDir, file));
  if (!key) {
    await pipeline(lines, createGzip(), hashTap(hash), target);
  } else {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(aadFor(name));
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
  log(`  saved  ${name}: ${count} row${count === 1 ? "" : "s"}`);
  return { name, file, count, sha256: hash.digest("hex"), columns };
}

// ---- Reading -------------------------------------------------------------------------

export async function readManifest(dir: string): Promise<BackupManifest> {
  let raw: string;
  try {
    raw = await readFile(path.join(dir, MANIFEST_FILE), "utf8");
  } catch {
    throw new BackupError(`No ${MANIFEST_FILE} in ${dir}`);
  }
  const manifest = JSON.parse(raw) as BackupManifest;
  if (manifest.format !== BACKUP_FORMAT)
    throw new BackupError(`Unknown backup format: ${String(manifest.format)}`);
  for (const t of manifest.tables) {
    ident(t.name);
    t.columns.forEach(ident);
    if (t.file !== `${t.name}.jsonl.gz`) throw new BackupError(`Unexpected file name: ${t.file}`);
  }
  return manifest;
}

/** The backup format of a folder ("" when there is no readable manifest). */
export async function backupFormatOf(dir: string): Promise<string> {
  try {
    const m = JSON.parse(await readFile(path.join(dir, MANIFEST_FILE), "utf8")) as {
      format?: unknown;
    };
    return typeof m.format === "string" ? m.format : "";
  } catch {
    return "";
  }
}

async function fileSha256(file: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

/** Stream the rows (JSON text, one per line) of one table file. */
async function readRows(
  dir: string,
  manifest: BackupManifest,
  entry: BackupTable,
  key: Buffer | null,
  onRow: (json: string) => Promise<void> | void,
): Promise<number> {
  const file = path.join(dir, entry.file);
  let count = 0;
  const consume = async (source: AsyncIterable<Buffer>) => {
    for await (const line of toLines(source)) {
      if (!line) continue;
      JSON.parse(line); // a damaged line fails here, not half-way through a restore
      await onRow(line);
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
  tables: number;
  rows: number;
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
  let rows = 0;
  for (const entry of manifest.tables) {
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
      const n = await readRows(dir, manifest, entry, key, () => {});
      if (n !== entry.count)
        problems.push(`${entry.name}: ${n} rows, manifest says ${entry.count}`);
      rows += n;
    } catch (err) {
      problems.push(`${entry.name}: ${errorText(err)}`);
    }
  }
  return { ok: problems.length === 0, problems, tables: manifest.tables.length, rows };
}

// ---- Restore ---------------------------------------------------------------------------

export interface RestoreResult {
  tables: number;
  rows: number;
}

/** The production database name, in any letter case, is never a restore target. */
export function assertRestoreName(name: string): void {
  if (name.toLowerCase() === PRODUCTION_DB_NAME)
    throw new BackupError(
      `Refusing to restore into "${name}" (the production database name). Restore into a new database instead.`,
    );
}

/**
 * The target must be a migrated (`prisma migrate deploy`), empty, non-production database
 * on the same schema version as the backup.
 */
export async function assertRestoreTarget(db: Session, manifest: BackupManifest): Promise<void> {
  const { rows: current } = await db.query<{ name: string }>("SELECT current_database() AS name");
  const name = current[0]!.name;
  assertRestoreName(name);
  const migrations = await appliedMigrations(db);
  if (migrations.length === 0)
    throw new BackupError(
      `"${name}" has no schema yet: run \`prisma migrate deploy\` against it first (with its own URL).`,
    );
  if (migrations.join(",") !== manifest.migrations.join(","))
    throw new BackupError(
      `"${name}" is on a different schema version than the backup (${migrations.length} vs ${manifest.migrations.length} migrations): migrate it to the same version first.`,
    );
  const tables = new Set(await tablesOf(db));
  const nonEmpty: string[] = [];
  for (const t of tables) {
    if (t === MIGRATIONS_TABLE || SEEDED_TABLES.has(t)) continue;
    const { rows } = await db.query(`SELECT 1 FROM ${ident(t)} LIMIT 1`);
    if (rows.length > 0) nonEmpty.push(t);
  }
  if (nonEmpty.length > 0)
    throw new BackupError(
      `Refusing to restore into "${name}": ${nonEmpty.length} table(s) already have data. Restores only go into an empty database.`,
    );
  for (const entry of manifest.tables) {
    if (!tables.has(entry.name))
      throw new BackupError(`"${name}" has no table ${entry.name}: schema mismatch.`);
    const cols = new Set(await columnsOf(db, entry.name));
    const missing = entry.columns.filter((c) => !cols.has(c));
    if (missing.length)
      throw new BackupError(`${entry.name}: the target lacks column(s) ${missing.join(", ")}.`);
  }
}

export async function restoreBackup(
  dir: string,
  db: Session,
  opts: { passphrase?: string; log?: (line: string) => void } = {},
): Promise<RestoreResult> {
  const log = opts.log ?? (() => {});
  const manifest = await readManifest(dir);
  await assertRestoreTarget(db, manifest);
  const check = await verifyBackup(dir, opts);
  if (!check.ok)
    throw new BackupError(`The backup failed verification:\n  - ${check.problems.join("\n  - ")}`);
  const key =
    manifest.encrypted && manifest.kdf ? deriveKey(opts.passphrase ?? "", manifest.kdf) : null;

  const byName = new Map(manifest.tables.map((t) => [t.name, t]));
  const order = await dependencyOrder(db, [...byName.keys()]);
  let rows = 0;
  await db.query("BEGIN");
  try {
    await db.query("SET LOCAL TimeZone = 'UTC'");
    // Re-checked inside the transaction: nothing can slip in between.
    await assertRestoreTarget(db, manifest);
    for (const name of order) {
      const entry = byName.get(name)!;
      const cols = entry.columns.map(ident).join(", ");
      const merge = SEEDED_TABLES.has(name) ? " ON CONFLICT DO NOTHING" : "";
      let batch: string[] = [];
      const flush = async () => {
        if (batch.length === 0) return;
        // json_populate_recordset converts every value with the column's own type, so
        // the text PostgreSQL wrote comes back exactly (numerics, timestamps, JSON).
        await db.query(
          `INSERT INTO ${ident(name)} (${cols})
             SELECT ${cols} FROM json_populate_recordset(NULL::${ident(name)}, $1::json)${merge}`,
          [`[${batch.join(",")}]`],
        );
        batch = [];
      };
      const n = await readRows(dir, manifest, entry, key, async (json) => {
        batch.push(json);
        if (batch.length >= INSERT_ROWS) await flush();
      });
      await flush();
      const { rows: counted } = await db.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM ${ident(name)}`,
      );
      const count = counted[0]!.count;
      if (Number(count) !== entry.count)
        throw new BackupError(`${name}: ${count} rows after the restore, expected ${entry.count}`);
      rows += n;
      log(`  restored ${name}: ${n}`);
    }
    await db.query("COMMIT");
  } catch (err) {
    await db.query("ROLLBACK").catch(() => {});
    throw err;
  }
  await db.query("ANALYZE").catch(() => {});
  return { tables: manifest.tables.length, rows };
}
