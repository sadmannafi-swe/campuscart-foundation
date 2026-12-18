/**
 * Restore a verified backup into a NEW, EMPTY database — for restore drills, or
 * to recover into a fresh database that production is then pointed at. It never
 * writes into a database that already has collections, and never into the
 * production database name ("campuscart").
 *
 *   RESTORE_MONGODB_URI='mongodb://127.0.0.1:27017/?replicaSet=rs0' \
 *   BACKUP_PASSPHRASE='…' npm run db:mongo-restore -- <backup folder> --target-db campuscart_restore_test
 *
 * The target comes only from RESTORE_MONGODB_URI (never MONGODB_URI), and a remote
 * target needs --yes.
 */
import path from "node:path";
import { MongoClient } from "mongodb";
import { restoreBackup } from "../server/lib/mongoBackup";
import { isLocalMongoUri, mongoHosts } from "../server/lib/dbSafety";
import { errorMessage } from "../server/lib/log";

const args = process.argv.slice(2);
const dir = args[0] && !args[0].startsWith("--") ? args[0] : undefined;
const targetIndex = args.indexOf("--target-db");
const targetDb = targetIndex >= 0 ? args[targetIndex + 1]?.trim() : undefined;

function fail(message: string): never {
  console.error(`✖ ${message}`);
  process.exit(1);
}

if (!dir || !targetDb)
  fail("Usage: npm run db:mongo-restore -- <backup folder> --target-db <new empty database>");
const uri = process.env["RESTORE_MONGODB_URI"];
if (!uri)
  fail("Set RESTORE_MONGODB_URI to the MongoDB to restore into (MONGODB_URI is never used).");
if (!/^[A-Za-z0-9_-]{1,63}$/.test(targetDb)) fail("Invalid --target-db name.");
if (!isLocalMongoUri(uri) && !args.includes("--yes"))
  fail(
    `This creates the database "${targetDb}" on ${mongoHosts(uri).join(", ") || "an SRV cluster"}.\n  Run again with --yes to confirm.`,
  );

const client = new MongoClient(uri, { appName: "campuscart-restore" });
try {
  await client.connect();
  console.log(`Restoring ${path.resolve(dir)} → "${targetDb}" (must be empty)`);
  const result = await restoreBackup(path.resolve(dir), client.db(targetDb), {
    passphrase: process.env["BACKUP_PASSPHRASE"],
    log: (line) => console.log(line),
  });
  console.log(`✓ Restored ${result.collections} collections, ${result.documents} documents.`);
} catch (err) {
  fail(errorMessage(err, 1000));
} finally {
  await client.close();
}
