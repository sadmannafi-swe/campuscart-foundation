/**
 * Read-only health check of the Better Auth tables on PostgreSQL: which lookup indexes
 * exist and whether any values that must be unique are duplicated. It reads the catalog
 * (pg_index) and runs counting queries only, never writes, and reports counts — never
 * e-mail addresses, tokens or ids.
 *
 * On PostgreSQL every index comes from the Prisma migrations (Better Auth creates none), so
 * a missing index means a migration was not applied.
 */

/** Anything that runs a query: a pg Pool, Client or PoolClient. */
export interface Queryable {
  query<R extends object = Record<string, unknown>>(sql: string): Promise<{ rows: R[] }>;
}

/** Lookups that must be backed by an index (table, columns in order, must it be unique). */
export const AUTH_INDEX_EXPECTATIONS = [
  { table: "user", columns: ["email"], unique: true, owner: "better-auth" },
  { table: "session", columns: ["token"], unique: true, owner: "better-auth" },
  { table: "session", columns: ["userId"], unique: false, owner: "better-auth" },
  { table: "account", columns: ["userId"], unique: false, owner: "better-auth" },
  { table: "verification", columns: ["identifier"], unique: false, owner: "better-auth" },
  { table: "rateLimit", columns: ["key"], unique: true, owner: "better-auth" },
  // Google sign-in: account by provider + provider account id.
  { table: "account", columns: ["providerId", "accountId"], unique: false, owner: "campuscart" },
] as const;

/** Values that must not repeat; each check counts values that occur more than once. */
const DUPLICATE_CHECKS: { name: string; table: string; groupBy: string }[] = [
  // Better Auth stores e-mails lower-cased; the case-insensitive check also catches older rows.
  { name: "user.email (case-insensitive)", table: "user", groupBy: 'lower("email")' },
  { name: "session.token", table: "session", groupBy: '"token"' },
  { name: "rateLimit.key", table: "rateLimit", groupBy: '"key"' },
  {
    name: "account (providerId, accountId)",
    table: "account",
    groupBy: '"providerId", "accountId"',
  },
];

export interface AuthIndexAudit {
  indexes: {
    table: string;
    columns: string[];
    owner: string;
    present: boolean;
    /** null when the index is missing */
    unique: boolean | null;
    ok: boolean;
  }[];
  duplicates: { name: string; duplicateValues: number; affectedRows: number }[];
}

/** Every index of the current schema with its columns in order. */
const INDEX_SQL = `
  SELECT t.relname AS "table", ix.indisunique AS "unique",
         array_agg(a.attname::text ORDER BY k.ord) AS "columns"
    FROM pg_index ix
    JOIN pg_class i ON i.oid = ix.indexrelid
    JOIN pg_class t ON t.oid = ix.indrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    CROSS JOIN LATERAL unnest(ix.indkey) WITH ORDINALITY AS k(attnum, ord)
    JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = k.attnum
   WHERE n.nspname = current_schema()
   GROUP BY i.oid, t.relname, ix.indisunique`;

const TABLES_SQL = `
  SELECT c.relname AS "table" FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = current_schema() AND c.relkind IN ('r', 'p')`;

export async function auditAuthIndexes(db: Queryable): Promise<AuthIndexAudit> {
  const { rows: found } = await db.query<{ table: string; unique: boolean; columns: string[] }>(
    INDEX_SQL,
  );
  const { rows: tableRows } = await db.query<{ table: string }>(TABLES_SQL);
  const tables = new Set(tableRows.map((r) => r.table));

  const indexes = AUTH_INDEX_EXPECTATIONS.map((e) => {
    const same = found.filter(
      (f) => f.table === e.table && f.columns.join(",") === e.columns.join(","),
    );
    // A unique index serves a non-unique lookup too; prefer reporting the unique one.
    const hit = same.find((f) => f.unique) ?? same[0];
    const unique = hit ? hit.unique : null;
    return {
      table: e.table,
      columns: [...e.columns],
      owner: e.owner,
      present: !!hit,
      unique,
      ok: !!hit && (!e.unique || unique === true),
    };
  });

  const duplicates = [];
  for (const c of DUPLICATE_CHECKS) {
    if (!tables.has(c.table)) {
      duplicates.push({ name: c.name, duplicateValues: 0, affectedRows: 0 });
      continue;
    }
    // Fixed SQL: table and column names come from the constant list above, never from input.
    const { rows } = await db.query<{ values: string; rows: string }>(
      `SELECT count(*) AS "values", coalesce(sum(n), 0) AS "rows"
         FROM (SELECT count(*) AS n FROM "${c.table}" GROUP BY ${c.groupBy} HAVING count(*) > 1) d`,
    );
    duplicates.push({
      name: c.name,
      duplicateValues: Number(rows[0]?.values ?? 0),
      affectedRows: Number(rows[0]?.rows ?? 0),
    });
  }
  return { indexes, duplicates };
}
