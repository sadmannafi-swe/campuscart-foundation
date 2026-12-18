/**
 * Back up the CampusCart PostgreSQL database to a local folder. Read-only on the database
 * (one READ ONLY snapshot transaction).
 *
 *   BACKUP_PASSPHRASE='…16+ characters…' npm run db:backup -- --yes
 *
 * Source: BACKUP_DATABASE_URL (preferred: a read-only role), else DIRECT_URL, else
 * DATABASE_URL. Output: --out <folder>, else backups/<database>-<UTC timestamp>/
 * (git-ignored). Encrypted with BACKUP_PASSPHRASE; --unencrypted only for local throwaway
 * data. --include-all also saves sessions, verification tokens and rate-limit counters.
 * A remote source needs --yes (confirms you meant to read that server).
 *
 * The MongoDB database (rollback option during the migration): npm run db:mongo-backup.
 */
import path from "node:path";
import pg from "pg";
import { pgConfig } from "../server/lib/pgSession";
import { createBackup, MIN_PASSPHRASE_LENGTH } from "../server/lib/backup";
import { isLocalPostgresUrl, postgresHost } from "../server/lib/dbSafety";
import { databaseNameOf } from "../server/lib/prisma";
import { errorMessage } from "../server/lib/log";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const option = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

function fail(message: string): never {
  console.error(`✖ ${message}`);
  process.exit(1);
}

const url = (
  process.env["BACKUP_DATABASE_URL"] ||
  process.env["DIRECT_URL"] ||
  process.env["DATABASE_URL"] ||
  ""
).trim();
if (!url)
  fail("Set BACKUP_DATABASE_URL (or DIRECT_URL / DATABASE_URL) to the database to back up.");
const dbName = databaseNameOf(url) || "database";
const passphrase = process.env["BACKUP_PASSPHRASE"];
const unencrypted = flag("--unencrypted");

if (!unencrypted && (!passphrase || passphrase.length < MIN_PASSPHRASE_LENGTH))
  fail(
    `Backups contain personal data and password hashes, so they are encrypted.\n  Set BACKUP_PASSPHRASE (at least ${MIN_PASSPHRASE_LENGTH} characters) and keep it somewhere safe — without it the backup can't be restored.\n  (--unencrypted is only for local throwaway data.)`,
  );
if (unencrypted && !isLocalPostgresUrl(url))
  fail("--unencrypted is only allowed for a database on this machine.");
if (!isLocalPostgresUrl(url) && !flag("--yes"))
  fail(
    `This reads the remote database "${dbName}" on ${postgresHost(url)}.\n  Run again with --yes to confirm.`,
  );

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const outDir = path.resolve(option("--out") || path.join("backups", `${dbName}-${stamp}`));

const client = new pg.Client(
  pgConfig<pg.ClientConfig>(url, { application_name: "campuscart-backup" }),
);
try {
  await client.connect();
  console.log(`Backing up "${dbName}" → ${outDir}`);
  const manifest = await createBackup(client, outDir, {
    passphrase: unencrypted ? undefined : passphrase,
    exclude: flag("--include-all") ? [] : undefined,
    log: (line) => console.log(line),
  });
  const rows = manifest.tables.reduce((n, c) => n + c.count, 0);
  console.log(
    `✓ ${manifest.tables.length} tables, ${rows} rows (one snapshot, ${manifest.encrypted ? "encrypted" : "NOT encrypted"}).`,
  );
  console.log(`  Next: npm run db:verify-backup -- "${outDir}"`);
} catch (err) {
  fail(errorMessage(err, 1000));
} finally {
  await client.end().catch(() => {});
}
