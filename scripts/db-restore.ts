/**
 * Restore a verified PostgreSQL backup into a NEW, EMPTY database that already has the
 * schema (`prisma migrate deploy` with that database's URL) — for restore drills, or to
 * recover into a fresh database that production is then pointed at. It never writes into
 * a database that has data, and never into the production database name ("campuscart").
 * The whole restore is one transaction: all or nothing.
 *
 *   RESTORE_DATABASE_URL='postgresql://postgres:…@127.0.0.1:5432/campuscart_restore_test' \
 *   BACKUP_PASSPHRASE='…' npm run db:restore -- <backup folder>
 *
 * The target comes only from RESTORE_DATABASE_URL (never DATABASE_URL), and a remote
 * target needs --yes. MongoDB backups: npm run db:mongo-restore.
 */
import path from "node:path";
import pg from "pg";
import { pgConfig } from "../server/lib/pgSession";
import { assertRestoreName, restoreBackup } from "../server/lib/backup";
import { isLocalPostgresUrl, postgresHost } from "../server/lib/dbSafety";
import { databaseNameOf } from "../server/lib/prisma";
import { errorMessage } from "../server/lib/log";

const args = process.argv.slice(2);
const dir = args[0] && !args[0].startsWith("--") ? args[0] : undefined;

function fail(message: string): never {
  console.error(`✖ ${message}`);
  process.exit(1);
}

if (!dir) fail("Usage: npm run db:restore -- <backup folder>   (target: RESTORE_DATABASE_URL)");
const url = process.env["RESTORE_DATABASE_URL"]?.trim();
if (!url)
  fail(
    "Set RESTORE_DATABASE_URL to the empty, migrated database to restore into (DATABASE_URL is never used).",
  );
const name = databaseNameOf(url);
if (!name) fail("RESTORE_DATABASE_URL must name a database.");
try {
  assertRestoreName(name);
} catch (err) {
  fail(errorMessage(err, 500));
}
if (!isLocalPostgresUrl(url) && !args.includes("--yes"))
  fail(
    `This writes into the database "${name}" on ${postgresHost(url)}.\n  Run again with --yes to confirm.`,
  );

const client = new pg.Client(
  pgConfig<pg.ClientConfig>(url, { application_name: "campuscart-restore" }),
);
try {
  await client.connect();
  console.log(`Restoring ${path.resolve(dir)} → "${name}" (must be empty and migrated)`);
  const result = await restoreBackup(path.resolve(dir), client, {
    passphrase: process.env["BACKUP_PASSPHRASE"],
    log: (line) => console.log(line),
  });
  console.log(`✓ Restored ${result.tables} tables, ${result.rows} rows.`);
} catch (err) {
  fail(errorMessage(err, 1000));
} finally {
  await client.end().catch(() => {});
}
