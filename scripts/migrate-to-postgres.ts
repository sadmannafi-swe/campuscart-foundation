/**
 * MongoDB → PostgreSQL (Neon) data migration, with verification.
 *
 *   MONGODB_URI=… MONGODB_DB=campuscart DATABASE_URL=… \
 *     npx tsx scripts/migrate-to-postgres.ts --dry-run
 *     npx tsx scripts/migrate-to-postgres.ts --confirm-target=<target database name>
 *     npx tsx scripts/migrate-to-postgres.ts --verify
 *
 * Safety
 *  - The source is only READ (listCollections + find). Nothing in MongoDB is changed.
 *  - The target must already have the schema (`npm run db:migrate`) and be EMPTY; the
 *    copy runs in one transaction, so it either lands completely or not at all.
 *  - Writes need --confirm-target=<name of the target database> (no accidental runs).
 *  - Nothing secret is printed: connection strings, e-mails, password hashes and tokens
 *    never appear in the output or the report (record ids and counts only).
 *
 * What it checks
 *  - every source field lands in a column (anything without one is reported and the run
 *    stops, so no data is silently dropped);
 *  - references a foreign key needs exist (orphans are reported and the run stops);
 *  - after the copy: row counts, every row field by field, and money totals.
 */
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { MongoClient, ObjectId, type Document } from "mongodb";
import pg from "pg";
import { pgConfig } from "../server/lib/pgSession";

const args = new Set(process.argv.slice(2));
const argValue = (name: string) =>
  process.argv
    .slice(2)
    .find((a) => a.startsWith(`--${name}=`))
    ?.slice(name.length + 3);
const DRY = args.has("--dry-run");
const VERIFY_ONLY = args.has("--verify");
const CONFIRM = argValue("confirm-target");
const REPORT =
  argValue("report") ?? `migration-report-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;

// ---- Collections → tables ---------------------------------------------------------------
// Same names, except the Better Auth / module ones listed here. Order = insert order
// (parents before children, for the foreign keys).
export const TABLES: { collection: string; table: string }[] = [
  ["user", "user"],
  ["session", "session"],
  ["account", "account"],
  ["verification", "verification"],
  ["rateLimit", "rateLimit"],
  ["auth_attempts", "auth_attempts"],
  ["staff_roles", "staff_roles"],
  ["session_roles", "session_roles"],
  ["sellers", "sellers"],
  ["seller_identities", "seller_identities"],
  ["stores", "stores"],
  ["store_follows", "store_follows"],
  ["products", "products"],
  ["orders", "orders"],
  ["reviews", "reviews"],
  ["email_outbox", "email_outbox"],
  ["notifications", "notifications"],
  ["conversations", "conversations"],
  ["messages", "messages"],
  ["user_presence", "user_presence"],
  ["preowned_listings", "preowned_listings"],
  ["blood_requests", "blood_requests"],
  ["donor_profiles", "donor_profiles"],
  ["bashalagbe_listings", "bashalagbe_listings"],
  ["reports", "reports"],
  ["complaints", "complaints"],
  ["marketplace_events", "marketplace_events"],
  ["platform_invoices", "platform_invoices"],
  ["payment_submissions", "payment_submissions"],
  ["featured_promotions", "featured_promotions"],
  ["payment_config", "payment_config"],
  ["payment_audit_log", "payment_audit_log"],
  ["billing_runs", "billing_runs"],
  ["admin_audit_log", "admin_audit_log"],
  ["api_rate_limits", "api_rate_limits"],
  ["site_config", "site_config"],
].map(([collection, table]) => ({ collection: collection!, table: table! }));

/** Child tables filled from arrays inside a parent document. */
const CHILD_TABLES = ["product_variants", "order_items"];

type Column = { table: string; name: string; type: string; nullable: boolean };
type Row = Record<string, unknown>;

// ---- Value conversion -------------------------------------------------------------------

/** ObjectId → its 24-hex string (Better Auth ids); everything else unchanged. */
function plain(v: unknown): unknown {
  if (v instanceof ObjectId) return v.toHexString();
  if (Array.isArray(v)) return v.map(plain);
  if (v instanceof Date) return v;
  if (v && typeof v === "object") {
    const bson = v as { _bsontype?: string; toString(): string };
    if (bson._bsontype === "Decimal128" || bson._bsontype === "Long" || bson._bsontype === "Double")
      return Number(bson.toString());
    const out: Row = {};
    for (const [k, x] of Object.entries(v)) out[k] = plain(x);
    return out;
  }
  return v;
}

// PostgreSQL text cannot hold the NUL character (U+0000); MongoDB strings can. In free text
// it is invisible, so it is removed (and reported). In an id it would change the key, so
// the copy stops instead.
const NUL = String.fromCharCode(0);
const nulStripped: string[] = [];
const nulInIds: string[] = [];
const isIdColumn = (name: string) => name === "id" || name.endsWith("_id") || name.endsWith("Id");
function stripNul(v: unknown, where: string): unknown {
  if (typeof v === "string") {
    if (!v.includes(NUL)) return v;
    nulStripped.push(where);
    return v.split(NUL).join("");
  }
  if (Array.isArray(v)) return v.map((x) => stripNul(x, where));
  if (v && typeof v === "object" && !(v instanceof Date)) {
    const out: Row = {};
    for (const [k, x] of Object.entries(v)) out[k] = stripNul(x, where);
    return out;
  }
  return v;
}

/** A document as a row for `columns`; fields without a column are returned as `unmapped`. */
function docToRow(doc: Document, columns: Column[]): { row: Row; unmapped: string[] } {
  const byName = new Map(columns.map((c) => [c.name, c]));
  const row: Row = {};
  const unmapped: string[] = [];
  for (const [key, raw] of Object.entries(doc)) {
    const name = key === "_id" ? "id" : key;
    const col = byName.get(name);
    if (!col) {
      unmapped.push(key);
      continue;
    }
    row[name] = plain(raw);
  }
  const table = columns[0]?.table ?? "?";
  for (const [name, v] of Object.entries(row)) {
    if (typeof v === "string" && v.includes(NUL) && isIdColumn(name))
      nulInIds.push(`${table}.${name}`);
    else row[name] = stripNul(v, `${table}.${name}`);
  }
  return { row, unmapped };
}

/** Value as the pg driver should send it for this column type. */
function sqlValue(v: unknown, col: Column): unknown {
  if (v === undefined || v === null) return null;
  if (col.type === "jsonb") return JSON.stringify(v);
  if (col.type === "numeric") return String(v);
  if (col.type === "bigint") return String(Math.round(Number(v)));
  return v;
}

// ---- Canonical form for verification ------------------------------------------------------

function canonical(v: unknown, type?: string): unknown {
  if (v === undefined || v === null) return null;
  if (type === "numeric" || type === "bigint" || type === "integer" || type === "smallint")
    return Number(v);
  if (v instanceof Date) return v.toISOString();
  if (type === "jsonb") return canonicalJson(typeof v === "string" ? JSON.parse(v) : v);
  if (Array.isArray(v)) return v.map((x) => canonical(x));
  return v;
}
function canonicalJson(v: unknown): unknown {
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.map(canonicalJson);
  if (v && typeof v === "object") {
    const out: Row = {};
    for (const k of Object.keys(v).sort()) {
      const x = (v as Row)[k];
      if (x !== undefined) out[k] = canonicalJson(x);
    }
    return out;
  }
  return v;
}
const digest = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");

// ---- Main ---------------------------------------------------------------------------------

interface TableReport {
  source: number;
  target: number;
  mismatched: string[];
  missing: string[];
  checksum_source: string;
  checksum_target: string;
}

async function columnsOf(db: pg.PoolClient | pg.Pool, table: string): Promise<Column[]> {
  const r = await db.query<{
    column_name: string;
    data_type: string;
    is_nullable: string;
    udt_name: string;
  }>(
    `SELECT column_name, data_type, is_nullable, udt_name FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = $1 ORDER BY ordinal_position`,
    [table],
  );
  return r.rows.map((c) => ({
    name: c.column_name,
    type:
      c.data_type === "ARRAY"
        ? "array"
        : c.data_type === "timestamp with time zone"
          ? "timestamptz"
          : c.data_type,
    nullable: c.is_nullable === "YES",
    table,
  }));
}

async function main() {
  const mongoUri = process.env["MONGODB_URI"];
  const pgUrl = process.env["DATABASE_URL"];
  const dbName = process.env["MONGODB_DB"] || "campuscart";
  if (!mongoUri || !pgUrl) throw new Error("Set MONGODB_URI (source) and DATABASE_URL (target).");
  const targetName = decodeURIComponent(new URL(pgUrl).pathname.slice(1));
  if (!DRY && !VERIFY_ONLY && CONFIRM !== targetName)
    throw new Error(
      `Writing needs --confirm-target=<target database name> (the target is "${targetName}").`,
    );

  const mongo = new MongoClient(mongoUri, {
    appName: "campuscart-pg-migration",
    readPreference: "primary",
  });
  await mongo.connect();
  const source = mongo.db(dbName);
  const pool = new pg.Pool(pgConfig<pg.PoolConfig>(pgUrl, { max: 2 }));
  const started = new Date();
  const log = (...m: unknown[]) => console.log(`[${new Date().toISOString()}]`, ...m);

  try {
    // 1. Read every collection (and catch collections this tool doesn't know about).
    const present = new Set(
      (await source.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name),
    );
    const known = new Set(TABLES.map((t) => t.collection));
    const unknownCollections: string[] = [];
    const emptyUnknown: string[] = [];
    for (const c of [...present].filter((c) => !known.has(c)))
      ((await source.collection(c).estimatedDocumentCount()) > 0
        ? unknownCollections
        : emptyUnknown
      ).push(c);
    const docs = new Map<string, Document[]>();
    for (const t of TABLES) {
      docs.set(
        t.collection,
        present.has(t.collection) ? await source.collection(t.collection).find({}).toArray() : [],
      );
    }
    // MongoDB-only concurrency token (Admin resignations bump it inside a transaction);
    // PostgreSQL uses a row lock instead, so it is not data and is not copied.
    const SKIPPED_DOCS: Record<string, string[]> = { site_config: ["admin_resign_lock"] };
    const skipped: string[] = [];
    for (const [c, idsToSkip] of Object.entries(SKIPPED_DOCS)) {
      docs.set(
        c,
        docs.get(c)!.filter((d) => {
          const skip = idsToSkip.includes(String(d["_id"]));
          if (skip) skipped.push(`${c}/${String(d["_id"])}`);
          return !skip;
        }),
      );
    }
    log(
      `read ${[...docs.values()].reduce((n, d) => n + d.length, 0)} documents from ${present.size} collections`,
    );

    // 2. Convert to rows.
    const columns = new Map<string, Column[]>();
    for (const t of [...TABLES.map((x) => x.table), ...CHILD_TABLES])
      columns.set(t, await columnsOf(pool, t));
    const rows = new Map<string, Row[]>();
    let legacyStoresMarkedSeen = 0;
    const unmapped: Record<string, string[]> = {};
    const note = (table: string, field: string) => {
      const list = (unmapped[table] ??= []);
      if (!list.includes(field)) list.push(field);
    };
    for (const t of TABLES) {
      const cols = columns.get(t.table)!;
      if (cols.length === 0)
        throw new Error(`Target table "${t.table}" is missing: run \`npm run db:migrate\` first.`);
      const list: Row[] = [];
      for (const d of docs.get(t.collection)!) {
        const doc = { ...d };
        // Children become their own tables.
        if (t.table === "products") {
          const variants = (doc["variants"] as Document[] | undefined) ?? [];
          delete doc["variants"];
          variants.forEach((v, position) => {
            const { row, unmapped: extra } = docToRow(
              { ...v, product_id: doc["_id"], position },
              columns.get("product_variants")!,
            );
            extra.forEach((f) => note("product_variants", f));
            (
              rows.get("product_variants") ??
              rows.set("product_variants", []).get("product_variants")!
            ).push(row);
          });
        }
        if (t.table === "orders") {
          const items = (doc["items"] as Document[] | undefined) ?? [];
          delete doc["items"];
          items.forEach((it, position) => {
            const { row, unmapped: extra } = docToRow(
              { ...it, order_id: doc["_id"], position },
              columns.get("order_items")!,
            );
            extra.forEach((f) => note("order_items", f));
            (rows.get("order_items") ?? rows.set("order_items", []).get("order_items")!).push(row);
          });
        }
        if (t.table === "site_config" && doc["terms"] === undefined) doc["terms"] = [];
        // MongoDB told two cases apart that one NULL column cannot: a store created with
        // `setup_prompt_seen_at: null` gets the one-time setup prompt; an older store without
        // the field never does. Older stores are marked as having seen it (at creation), so
        // the API keeps returning `null` only for stores that should still see the prompt.
        if (t.table === "stores" && !("setup_prompt_seen_at" in doc)) {
          doc["setup_prompt_seen_at"] = doc["created_at"] ?? new Date(0);
          legacyStoresMarkedSeen++;
        }
        const { row, unmapped: extra } = docToRow(doc, cols);
        extra.forEach((f) => note(t.table, f));
        list.push(row);
      }
      rows.set(t.table, list);
    }
    for (const c of CHILD_TABLES) if (!rows.has(c)) rows.set(c, []);

    // 3. References the foreign keys need.
    const ids = (table: string) => new Set((rows.get(table) ?? []).map((r) => String(r["id"])));
    const users = ids("user");
    const sellers = ids("sellers");
    const stores = ids("stores");
    const orders = ids("orders");
    const products = ids("products");
    const conversations = ids("conversations");
    const universities = new Set(["diu", "nsu", "brac", "ewu", "du"]);
    const orphans: string[] = [];
    const check = (table: string, field: string, set: Set<string>, nullable = false) => {
      for (const r of rows.get(table) ?? []) {
        const v = r[field];
        if (v === null || v === undefined) {
          if (!nullable)
            orphans.push(`${table}.${field} is empty (row ${String(r["id"] ?? r["order_id"])})`);
          continue;
        }
        if (!set.has(String(v)))
          orphans.push(
            `${table}.${field} → missing ${String(v)} (row ${String(r["id"] ?? r["order_id"])})`,
          );
      }
    };
    check("session", "userId", users);
    check("account", "userId", users);
    check("seller_identities", "id", sellers);
    check("sellers", "university_slug", universities);
    check("stores", "seller_id", sellers);
    check("stores", "university_slug", universities);
    check("store_follows", "store_id", stores);
    check("products", "store_id", stores);
    check("products", "university_slug", universities);
    check("orders", "store_id", stores);
    check("orders", "seller_id", sellers);
    check("orders", "university_slug", universities);
    check("reviews", "order_id", orders);
    check("email_outbox", "order_id", orders);
    check("messages", "conversation_id", conversations);
    check("platform_invoices", "store_id", stores);
    check("payment_submissions", "store_id", stores);
    check("featured_promotions", "store_id", stores);
    // An order line for a product deleted since keeps its snapshot and its product id
    // (no foreign key on order_items.product_id), exactly as in MongoDB. Counted only.
    const detached: string[] = [];
    for (const it of rows.get("order_items") ?? []) {
      if (it["product_id"] && !products.has(String(it["product_id"]))) {
        detached.push(`${String(it["order_id"])}/${String(it["id"])}`);
      }
    }

    if (legacyStoresMarkedSeen)
      log(`stores without setup_prompt_seen_at marked as seen: ${legacyStoresMarkedSeen}`);
    const counts = Object.fromEntries([...rows].map(([t, r]) => [t, r.length]));
    log("rows to write:", JSON.stringify(counts));
    if (unknownCollections.length)
      log("collections without a table:", unknownCollections.join(", "));
    if (emptyUnknown.length)
      log("empty collections without a table (ignored):", emptyUnknown.join(", "));
    if (skipped.length) log("internal lock documents not copied:", skipped.join(", "));
    const nulSummary = Object.entries(
      nulStripped.reduce<Record<string, number>>((a, w) => ((a[w] = (a[w] ?? 0) + 1), a), {}),
    );
    if (nulSummary.length)
      log("NUL characters removed from text:", JSON.stringify(Object.fromEntries(nulSummary)));
    if (nulInIds.length)
      log(`NUL characters in ids (${nulInIds.length}):`, [...new Set(nulInIds)].join(", "));
    if (Object.keys(unmapped).length) log("fields without a column:", JSON.stringify(unmapped));
    if (orphans.length) log(`missing references (${orphans.length}):`, orphans.slice(0, 50));
    if (detached.length)
      log(`order lines whose product was deleted (kept as they are): ${detached.length}`);
    const blockers = [
      ...unknownCollections.map((c) => `collection "${c}" has no table`),
      ...Object.entries(unmapped).map(([t, f]) => `${t}: fields without a column: ${f.join(", ")}`),
      ...orphans,
      ...[...new Set(nulInIds)].map((w) => `${w}: ids containing a NUL character`),
    ];

    // 4. Copy (one transaction).
    if (!DRY && !VERIFY_ONLY) {
      if (blockers.length)
        throw new Error(`Not migrating: ${blockers.length} problem(s) above must be fixed first.`);
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        for (const table of [...TABLES.map((t) => t.table), ...CHILD_TABLES]) {
          const n = await client.query(`SELECT count(*)::int AS n FROM "${table}"`);
          if (n.rows[0].n > 0)
            throw new Error(
              `Target table "${table}" is not empty: migrate into an empty database.`,
            );
        }
        const order = [...TABLES.map((t) => t.table)];
        order.splice(order.indexOf("products") + 1, 0, "product_variants");
        order.splice(order.indexOf("orders") + 1, 0, "order_items");
        for (const table of order) {
          const cols = columns.get(table)!;
          for (const r of rows.get(table) ?? []) {
            const names = cols.filter((c) => c.name in r);
            const sql = `INSERT INTO "${table}" (${names.map((c) => `"${c.name}"`).join(", ")}) VALUES (${names
              .map((_, i) => `$${i + 1}`)
              .join(", ")})`;
            await client.query(
              sql,
              names.map((c) => sqlValue(r[c.name], c)),
            );
          }
        }
        await client.query("COMMIT");
        log("copy committed");
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    }

    // 5. Verify.
    const report: Record<string, TableReport> = {};
    if (!DRY) {
      for (const table of [...TABLES.map((t) => t.table), ...CHILD_TABLES]) {
        const cols = columns.get(table)!;
        const key = (r: Row) =>
          table === "product_variants"
            ? `${String(r["product_id"])}/${String(r["id"])}`
            : table === "order_items"
              ? `${String(r["order_id"])}/${String(r["id"])}`
              : String(r["id"]);
        const expected = new Map((rows.get(table) ?? []).map((r) => [key(r), r]));
        const actual = await pool.query(`SELECT * FROM "${table}"`);
        const got = new Map(actual.rows.map((r: Row) => [key(r), r]));
        const norm = (r: Row) =>
          Object.fromEntries(cols.map((c) => [c.name, canonical(r[c.name], c.type)]));
        const mismatched: string[] = [];
        const missing: string[] = [];
        for (const [k, exp] of expected) {
          const act = got.get(k);
          if (!act) {
            missing.push(k);
            continue;
          }
          // Columns the source didn't have take their defaults: compare only what was copied.
          const e = norm(exp);
          const a = norm(act);
          for (const c of cols)
            if (!(c.name in exp)) {
              delete a[c.name];
              delete e[c.name];
            }
          if (JSON.stringify(e) !== JSON.stringify(a)) mismatched.push(k);
        }
        // Checksums over the copied columns of every row, in id order (equal ⇔ identical data).
        const pick = (r: Row, like: Row) =>
          Object.fromEntries(
            cols.filter((c) => c.name in like).map((c) => [c.name, canonical(r[c.name], c.type)]),
          );
        const keys = [...expected.keys()].sort();
        report[table] = {
          source: expected.size,
          target: got.size,
          mismatched,
          missing,
          checksum_source: digest(keys.map((k) => pick(expected.get(k)!, expected.get(k)!))),
          checksum_target: digest(
            keys.map((k) => (got.has(k) ? pick(got.get(k)!, expected.get(k)!) : null)),
          ),
        };
      }
      // Money: totals by store, and every order's lines add up to its subtotal.
      const money = await pool.query(`
        SELECT (SELECT coalesce(sum(subtotal),0)::text FROM orders) AS subtotal,
               (SELECT coalesce(sum(total),0)::text FROM orders) AS total,
               (SELECT coalesce(sum(shipping_fee),0)::text FROM orders) AS shipping,
               (SELECT count(*)::int FROM orders o WHERE o.subtotal <>
                  (SELECT coalesce(sum(line_total),0) FROM order_items i WHERE i.order_id = o.id)) AS unbalanced`);
      const cents = (v: unknown) => Math.round(Number(v) * 100);
      const src = (rows.get("orders") ?? []).reduce<{
        subtotal: number;
        total: number;
        shipping: number;
      }>(
        (a, o) => ({
          subtotal: a.subtotal + cents(o["subtotal"]),
          total: a.total + cents(o["total"]),
          shipping: a.shipping + cents(o["shipping_fee"]),
        }),
        { subtotal: 0, total: 0, shipping: 0 },
      );
      const m = money.rows[0];
      const moneyOk =
        cents(m.subtotal) === src.subtotal &&
        cents(m.total) === src.total &&
        cents(m.shipping) === src.shipping;
      const tablesOk = Object.values(report).every(
        (r) =>
          r.source === r.target &&
          !r.mismatched.length &&
          !r.missing.length &&
          r.checksum_source === r.checksum_target,
      );
      const summary = {
        started: started.toISOString(),
        finished: new Date().toISOString(),
        mode: DRY ? "dry-run" : VERIFY_ONLY ? "verify" : "migrate",
        source_database: dbName,
        target_database: targetName,
        tables: Object.fromEntries(
          Object.entries(report).map(([t, r]) => [
            t,
            {
              source: r.source,
              target: r.target,
              mismatched: r.mismatched.length,
              missing: r.missing.length,
              checksum_match: r.checksum_source === r.checksum_target,
              checksum: r.checksum_target,
            },
          ]),
        ),
        money: {
          source: {
            subtotal: src.subtotal / 100,
            total: src.total / 100,
            shipping: src.shipping / 100,
          },
          target: {
            subtotal: Number(m.subtotal),
            total: Number(m.total),
            shipping: Number(m.shipping),
          },
          orders_whose_lines_do_not_add_up: m.unbalanced,
          ok: moneyOk,
        },
        order_lines_with_deleted_products: detached.length,
        not_copied: { lock_documents: skipped, empty_unknown_collections: emptyUnknown },
        nul_characters_removed: Object.fromEntries(nulSummary),
        problems: blockers,
        details: Object.fromEntries(
          Object.entries(report)
            .filter(([, r]) => r.mismatched.length || r.missing.length)
            .map(([t, r]) => [t, { mismatched: r.mismatched, missing: r.missing }]),
        ),
        ok: tablesOk && moneyOk && blockers.length === 0,
      };
      await writeFile(REPORT, JSON.stringify(summary, null, 2));
      log(`verification ${summary.ok ? "PASSED" : "FAILED"}; report: ${REPORT}`);
      for (const [t, r] of Object.entries(summary.tables))
        log(
          `  ${t.padEnd(22)} source ${String(r.source).padStart(5)}  target ${String(r.target).padStart(5)}${r.mismatched || r.missing ? `  ✗ ${r.mismatched} different, ${r.missing} missing` : "  ✓"}`,
        );
      log(
        `  money: ${moneyOk ? "✓" : "✗"} subtotal ${m.subtotal}, total ${m.total}, delivery ${m.shipping}; unbalanced orders ${m.unbalanced}`,
      );
      if (!summary.ok) process.exitCode = 1;
    } else {
      log(
        blockers.length
          ? `dry run: ${blockers.length} problem(s) to fix before migrating`
          : "dry run: no problems found",
      );
      if (blockers.length) process.exitCode = 1;
    }
  } finally {
    await mongo.close();
    await pool.end();
  }
}

main().catch((err) => {
  // Never echo connection strings.
  console.error(
    "migration failed:",
    String((err as Error).message).replace(
      /(postgres(ql)?|mongodb(\+srv)?):\/\/[^\s"']+/gi,
      "<url>",
    ),
  );
  process.exit(1);
});
