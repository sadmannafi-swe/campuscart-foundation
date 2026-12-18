import type { Db } from "mongodb";

/**
 * Read-only health check of the Better Auth collections: which lookup indexes exist and
 * whether any values that must be unique are duplicated. It runs only `listIndexes` and
 * aggregations, never writes, and reports counts — never e-mail addresses, tokens or ids.
 */

/** Lookups that must be backed by an index (collection, key, must it be unique). */
export const AUTH_INDEX_EXPECTATIONS = [
  // Created by Better Auth's MongoDB adapter on first use.
  { collection: "user", key: { email: 1 }, unique: true, owner: "better-auth" },
  { collection: "session", key: { token: 1 }, unique: true, owner: "better-auth" },
  { collection: "session", key: { userId: 1 }, unique: false, owner: "better-auth" },
  { collection: "account", key: { userId: 1 }, unique: false, owner: "better-auth" },
  { collection: "verification", key: { identifier: 1 }, unique: false, owner: "better-auth" },
  { collection: "rateLimit", key: { key: 1 }, unique: true, owner: "better-auth" },
  // Created by CampusCart (INDEX_SPECS in db.ts).
  {
    collection: "account",
    key: { providerId: 1, accountId: 1 },
    unique: false,
    owner: "campuscart",
  },
] as const;

/** Values that must not repeat; each check returns how many values occur more than once. */
const DUPLICATE_CHECKS: { name: string; collection: string; groupBy: Record<string, unknown> }[] = [
  // Better Auth stores e-mails lower-cased; the case-insensitive check also catches older rows.
  { name: "user.email (case-insensitive)", collection: "user", groupBy: { $toLower: "$email" } },
  { name: "session.token", collection: "session", groupBy: "$token" as never },
  { name: "rateLimit.key", collection: "rateLimit", groupBy: "$key" as never },
  {
    name: "account (providerId, accountId)",
    collection: "account",
    groupBy: { p: "$providerId", a: "$accountId" },
  },
];

export interface AuthIndexAudit {
  indexes: {
    collection: string;
    key: Record<string, number>;
    owner: string;
    present: boolean;
    /** null when the index is missing */
    unique: boolean | null;
    ok: boolean;
  }[];
  duplicates: { name: string; duplicateValues: number; affectedDocuments: number }[];
}

async function indexesOf(db: Db, collection: string) {
  try {
    return await db.collection(collection).listIndexes().toArray();
  } catch (err) {
    if ((err as { code?: number }).code === 26) return []; // collection doesn't exist yet
    throw err;
  }
}

export async function auditAuthIndexes(db: Db): Promise<AuthIndexAudit> {
  const indexes = await Promise.all(
    AUTH_INDEX_EXPECTATIONS.map(async (e) => {
      const found = (await indexesOf(db, e.collection)).find(
        (i) => JSON.stringify(i["key"]) === JSON.stringify(e.key),
      );
      const unique = found ? found["unique"] === true : null;
      return {
        collection: e.collection,
        key: { ...e.key } as Record<string, number>,
        owner: e.owner,
        present: !!found,
        unique,
        ok: !!found && (!e.unique || unique === true),
      };
    }),
  );
  const duplicates = await Promise.all(
    DUPLICATE_CHECKS.map(async (c) => {
      const [row] = await db
        .collection(c.collection)
        .aggregate<{ values: number; docs: number }>([
          { $group: { _id: c.groupBy, n: { $sum: 1 } } },
          { $match: { n: { $gt: 1 } } },
          { $group: { _id: null, values: { $sum: 1 }, docs: { $sum: "$n" } } },
        ])
        .toArray();
      return { name: c.name, duplicateValues: row?.values ?? 0, affectedDocuments: row?.docs ?? 0 };
    }),
  );
  return { indexes, duplicates };
}
