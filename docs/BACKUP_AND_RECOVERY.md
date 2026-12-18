# Backup and recovery runbook

> **Two databases during the PostgreSQL migration.** Production still runs on MongoDB
> Atlas until the cutover is approved; the PostgreSQL (Neon) tools below are for the
> new database. Both sets of tools stay until MongoDB is retired.

## PostgreSQL (Neon) — this branch's database

| Command                    | What it does                                                   | Touches a database?              |
| -------------------------- | -------------------------------------------------------------- | -------------------------------- |
| `npm run db:backup`        | Saves every table to a local folder (gzipped JSONL), encrypted | Reads only (READ ONLY snapshot)  |
| `npm run db:verify-backup` | Checks a backup folder (either format): checksums, decryption  | No                               |
| `npm run db:restore`       | Loads a backup into a **new, empty, migrated** database        | Writes only to that new database |

```sh
# Back up (source: BACKUP_DATABASE_URL, else DIRECT_URL, else DATABASE_URL)
export BACKUP_DATABASE_URL='postgresql://<read-only-role>:<password>@<neon-host>/<db>?sslmode=require'
export BACKUP_PASSPHRASE='<16+ characters, kept in your password manager>'
npm run db:backup -- --yes
npm run db:verify-backup -- backups/<db>-<timestamp>

# Restore drill: an empty database with the schema, then the restore (one transaction)
export RESTORE_DATABASE_URL='postgresql://postgres:<pw>@127.0.0.1:5432/campuscart_restore_test'
DATABASE_URL="$RESTORE_DATABASE_URL" npx prisma migrate deploy
npm run db:restore -- backups/<db>-<timestamp>
```

- The backup is one consistent snapshot (REPEATABLE READ, READ ONLY). Sessions,
  verification tokens and rate-limit counters are left out unless `--include-all`.
- Restore refuses a target that has data, that has different migrations, or that is named
  `campuscart`; it inserts in foreign-key order and checks every table's row count before
  committing.
- Neon's free plan also keeps a short point-in-time history (restore window) per branch;
  these file backups are the copy that does not depend on Neon.

## MongoDB Atlas — production until cutover, then the rollback copy

CampusCart's production database runs on a MongoDB Atlas **Free** cluster, and Free
clusters have **no automatic backups**. Until the cluster moves to a paid tier with
cloud backups, these manual backups are the only copy of the data.

The tools are in this repository and run on **your own computer**:

| Command                    | What it does                                          | Touches a database?              |
| -------------------------- | ----------------------------------------------------- | -------------------------------- |
| `npm run db:mongo-backup`  | Saves every collection to a local folder, encrypted   | Reads only                       |
| `npm run db:verify-backup` | Checks a backup folder: checksums, decryption, counts | No                               |
| `npm run db:mongo-restore` | Loads a backup into a **new, empty** database         | Writes only to that new database |

Safety rules built into the tools:

- Backups are **encrypted by default** (AES-256-GCM; the key comes from your
  passphrase via scrypt). Unencrypted backups are allowed only for a database on
  your own machine.
- Restores **never** write into a database that already has collections, and never
  into the production database name `campuscart`. Recovery always goes into a new
  database (see [Disaster recovery](#disaster-recovery)).
- Reading or writing a remote cluster needs `--yes` on the command line.
- Restore takes its target only from `RESTORE_MONGODB_URI` — never from
  `MONGODB_URI` — so it can't pick up production credentials from `.env.local`.
- Connection strings are never printed; errors are redacted.

> **Never run backups in GitHub Actions.** The repository is public: workflow logs
> and artifacts are visible to others, and a database password in repository
> secrets would be exposed to every workflow change.

---

## What a backup contains

A folder such as `backups/campuscart-2027-01-01T03-00-00-000Z/` with:

- one `<collection>.ndjson.gz` per collection — every document in canonical
  Extended JSON (exact BSON types), gzipped, then encrypted;
- `manifest.json` — database name, time, document counts, SHA-256 of each file,
  collection options (validators) and index definitions. It holds no document data.

Left out by default (not needed after a restore — people simply sign in again):
`session` (live sign-in tokens), `verification` (one-time links), `rateLimit` and
`api_rate_limits` (counters). Add `--include-all` to keep them.

**Not included:** images. Product photos, logos and student-ID photos live in
Cloudinary; the database only stores their addresses.

A backup contains personal data (names, phone numbers, addresses, private student
IDs) and password hashes. Treat the folder **and** the passphrase like passwords.

---

## One-time setup

1. **A read-only database user for backups.** Atlas → _Database Access_ → _Add New
   Database User_ → password authentication → _Built-in Role_: **Only read any
   database** (or a custom role with `read` on `campuscart`). Don't reuse the
   application's user.
2. **Network access.** Atlas → _Network Access_: add your current IP address while
   you take the backup (Atlas can add it with an expiry, e.g. 6 hours).
3. **A backup passphrase.** At least 16 characters, stored in your password
   manager. Without it, an encrypted backup cannot be restored — there is no
   recovery.
4. **Node.js 22** and this repository with `npm ci` done.

---

## Taking a backup

```bash
export BACKUP_MONGODB_URI='mongodb+srv://<backup-user>:<password>@<cluster-host>/'
export BACKUP_PASSPHRASE='<from your password manager>'
npm run db:mongo-backup -- --yes
```

Type these in your own terminal; don't save them in files inside the repository.
The tool prints the collections and counts, and the folder it wrote. Then:

```bash
npm run db:verify-backup -- backups/campuscart-<timestamp>
```

Only a backup that verifies is a backup. Then:

1. Copy the folder to **two** places that are not this computer — for example an
   encrypted USB drive and a private cloud folder. Never commit it (the
   `backups/` folder is git-ignored) and never post it anywhere public.
2. Close the terminal (clears the exported variables) and remove your IP from the
   Atlas access list if you added it.

### When

| When                                                  | Why                                                                           |
| ----------------------------------------------------- | ----------------------------------------------------------------------------- |
| Before launch                                         | A known-good starting point                                                   |
| Weekly                                                | Limits what a failure can lose to one week                                    |
| Before every deploy that adds indexes or changes data | New index specs are created automatically on the first request after a deploy |
| Before any manual data fix                            | So it can be undone                                                           |

Keep the last 4 weekly and the last 3 monthly backups; delete older copies.

### Consistency

The tool reads every collection inside one snapshot session, so the backup is a
single point in time. If the server can't provide snapshot reads, it falls back to
reading collection by collection and records `"consistency": "per-collection"` in
the manifest; take such backups at a quiet time. (Snapshot support on Atlas Free
clusters has not been verified yet — the manifest of your first backup will show it.)

---

## Restore drill (monthly)

A backup that has never been restored is a hope, not a backup. Restore into a
database on your own computer:

```bash
# A local MongoDB replica set (one-time): see https://www.mongodb.com/docs/manual/installation/
export RESTORE_MONGODB_URI='mongodb://127.0.0.1:27017/?replicaSet=rs0'
export BACKUP_PASSPHRASE='<from your password manager>'
npm run db:mongo-restore -- backups/campuscart-<timestamp> --target-db campuscart_drill
```

The restore verifies the backup first, recreates validators and indexes, and
checks every collection's count. Look around with `mongosh` or MongoDB Compass,
then drop `campuscart_drill`.

---

## Disaster recovery

If production data is lost or damaged:

1. **Stop writes if possible** (Vercel → the project → _Settings_ → pause or roll
   back the deployment) so the damage doesn't grow.
2. Take a backup of the current (damaged) state anyway — it may hold data newer
   than your last good backup.
3. Pick the newest backup that verifies.
4. Restore it into a **new** database on the production cluster, using a user
   that can create it:

   ```bash
   export RESTORE_MONGODB_URI='mongodb+srv://<admin-user>:<password>@<cluster-host>/'
   npm run db:mongo-restore -- backups/campuscart-<timestamp> --target-db campuscart_restored_20270101 --yes
   ```

5. Check it (counts in the output, a few records in Atlas Data Explorer).
6. Point production at it: Vercel → _Settings_ → _Environment Variables_ →
   Production `MONGODB_DB` = `campuscart_restored_20270101` → redeploy. The
   application user needs `readWrite` on the new database name.
7. Everyone signs in again (sessions are not restored). Anything written after the
   backup was taken is not in it — compare with the damaged copy from step 2.
8. Keep the damaged database until you're sure nothing else is needed from it.

---

## Moving to automatic backups

When CampusCart earns enough to pay for it, a paid Atlas tier (Flex or M10+) adds
managed snapshots and, on M10+, point-in-time restore. Keep these manual backups
until those have been tested with a restore.
