/**
 * Back up the CampusCart database to a local folder. Read-only on the database.
 *
 *   BACKUP_PASSPHRASE='…16+ characters…' npm run db:mongo-backup -- --yes
 *
 * Source: BACKUP_MONGODB_URI (preferred: a read-only database user), else MONGODB_URI.
 * Database: --db <name>, else MONGODB_DB, else "campuscart".
 * Output:   --out <folder>, else backups/<database>-<UTC timestamp>/ (git-ignored).
 * Encrypted with BACKUP_PASSPHRASE; --unencrypted only for local throwaway data.
 * --include-all also saves sessions, verification tokens and rate-limit counters.
 * A remote source needs --yes (confirms you meant to read that cluster).
 */
import path from "node:path";
import { MongoClient } from "mongodb";
import { createBackup, MIN_PASSPHRASE_LENGTH } from "../server/lib/mongoBackup";
import { isLocalMongoUri, mongoHosts } from "../server/lib/dbSafety";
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

const uri = process.env["BACKUP_MONGODB_URI"] || process.env["MONGODB_URI"];
if (!uri) fail("Set BACKUP_MONGODB_URI (or MONGODB_URI) to the database to back up.");
const dbName = option("--db") || process.env["MONGODB_DB"]?.trim() || "campuscart";
const passphrase = process.env["BACKUP_PASSPHRASE"];
const unencrypted = flag("--unencrypted");

if (!unencrypted && (!passphrase || passphrase.length < MIN_PASSPHRASE_LENGTH))
  fail(
    `Backups contain personal data and password hashes, so they are encrypted.\n  Set BACKUP_PASSPHRASE (at least ${MIN_PASSPHRASE_LENGTH} characters) and keep it somewhere safe — without it the backup can't be restored.\n  (--unencrypted is only for local throwaway data.)`,
  );
if (unencrypted && !isLocalMongoUri(uri))
  fail("--unencrypted is only allowed for a database on this machine.");
if (!isLocalMongoUri(uri) && !flag("--yes"))
  fail(
    `This reads the remote database "${dbName}" on ${mongoHosts(uri).join(", ") || "an SRV cluster"}.\n  Run again with --yes to confirm.`,
  );

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const outDir = path.resolve(option("--out") || path.join("backups", `${dbName}-${stamp}`));

const client = new MongoClient(uri, { appName: "campuscart-backup", readPreference: "primary" });
try {
  await client.connect();
  console.log(`Backing up "${dbName}" → ${outDir}`);
  const manifest = await createBackup(client, dbName, outDir, {
    passphrase: unencrypted ? undefined : passphrase,
    exclude: flag("--include-all") ? [] : undefined,
    log: (line) => console.log(line),
  });
  const docs = manifest.collections.reduce((n, c) => n + c.count, 0);
  console.log(
    `✓ ${manifest.collections.length} collections, ${docs} documents (${manifest.consistency} read, ${manifest.encrypted ? "encrypted" : "NOT encrypted"}).`,
  );
  console.log(`  Next: npm run db:verify-backup -- "${outDir}"`);
} catch (err) {
  fail(errorMessage(err, 1000));
} finally {
  await client.close();
}
