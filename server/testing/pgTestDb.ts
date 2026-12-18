/**
 * PostgreSQL test databases for the API tests.
 *
 * - TEST_DATABASE_URL names a local PostgreSQL server (any database on it, e.g.
 *   postgresql://postgres:pw@127.0.0.1:5432/postgres). The global setup
 *   (server/testDbGuard.ts) migrates a template database there once per run; each test
 *   file then gets its own copy (CREATE DATABASE … TEMPLATE …), dropped afterwards.
 * - `t.col.*()` / `t.collection(name)` read and write rows the way the tests did with
 *   MongoDB (documents with `_id`, plain numbers), through the same row mappers the app
 *   uses (server/lib/db.ts). Filters and updates support the operators the tests use;
 *   anything else throws, so a test can never silently match nothing. Test-only code.
 */
import { randomBytes } from "node:crypto";
import pg from "pg";
import type { PrismaClient } from "../generated/prisma/client";
import * as dbm from "../lib/db";
import { closePrisma, databaseHostOf, setPrismaForTests, toDoc } from "../lib/prisma";

export const TEST_DB = process.env["TEST_DATABASE_URL"];
export const TEMPLATE_DB = "cc_test_template";

/** The test server's URL with another database name. */
export function withDatabase(url: string, name: string): string {
  const u = new URL(url);
  u.pathname = `/${name}`;
  return u.toString();
}

/** A connection to the server's maintenance database (for CREATE / DROP DATABASE). */
export function adminClient(url = TEST_DB!): pg.Client {
  return new pg.Client({ connectionString: withDatabase(url, "postgres") });
}

const quoteIdent = (name: string) => {
  if (!/^[a-z0-9_]{1,63}$/.test(name)) throw new Error(`Unsafe database name: ${name}`);
  return `"${name}"`;
};

/** CREATE DATABASE name TEMPLATE source (retried while the template is briefly busy). */
export async function createDatabaseFrom(source: string, name: string, url = TEST_DB!) {
  const admin = adminClient(url);
  await admin.connect();
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        await admin.query(`CREATE DATABASE ${quoteIdent(name)} TEMPLATE ${quoteIdent(source)}`);
        return;
      } catch (err) {
        // 55006: source database is being accessed by other users.
        if ((err as { code?: string }).code !== "55006" || attempt >= 20) throw err;
        await new Promise((r) => setTimeout(r, 100 + Math.random() * 200));
      }
    }
  } finally {
    await admin.end();
  }
}

export async function dropDatabase(name: string, url = TEST_DB!) {
  const admin = adminClient(url);
  await admin.connect();
  try {
    await admin.query(`DROP DATABASE IF EXISTS ${quoteIdent(name)} WITH (FORCE)`);
  } finally {
    await admin.end();
  }
}

export interface TestDatabase {
  name: string;
  url: string;
  prisma: PrismaClient;
  col: ReturnType<typeof collections>;
  collection(name: string): TestCollection;
  /** Closes the app's connections and drops the database. */
  drop(): Promise<void>;
}

/**
 * A fresh, migrated database for one test file, made the app's database: DATABASE_URL
 * points at it and the Prisma client is reconnected. Call in beforeAll, before the app
 * is created; call `drop()` in afterAll.
 */
export async function openTestDatabase(label = "t"): Promise<TestDatabase> {
  if (!TEST_DB) throw new Error("TEST_DATABASE_URL is not set");
  const safe =
    label
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .slice(0, 20) || "t";
  const name = `cc_test_${safe}_${Date.now().toString(36)}_${randomBytes(3).toString("hex")}`;
  await createDatabaseFrom(TEMPLATE_DB, name);
  const url = withDatabase(TEST_DB, name);
  process.env["DATABASE_URL"] = url;
  delete process.env["DIRECT_URL"];
  const prisma = await setPrismaForTests(url);
  dbm.resetDatabaseStateForTests();
  const col = collections();
  return {
    name,
    url,
    prisma,
    col,
    collection: (n) => byCollectionName(n),
    async drop() {
      await closePrisma();
      await dropDatabase(name);
    },
  };
}

/** True when every host of the URL is this machine. */
export function isLocalDatabaseUrl(url: string): boolean {
  const host = databaseHostOf(url);
  return host === "localhost" || host === "[::1]" || /^127(\.\d{1,3}){3}$/.test(host);
}

// ---- MongoDB-style access to rows (tests only) ----------------------------------------

type Doc = Record<string, unknown>;
type Filter = Record<string, unknown>;
type MapperLike = {
  doc(row: object): unknown;
  data(doc: never): unknown;
  patch(fields: never): unknown;
};

interface TableSpec {
  /** Prisma delegate name. */
  model: string;
  mapper?: MapperLike;
  include?: object;
}

/** Rows without a document mapper: `id` ↔ `_id`, Decimal → number. */
const plainMapper: MapperLike = {
  doc: (row) => toDoc<Doc>(row),
  data: ((d: Doc) => renameId(d)) as never,
  patch: ((d: Doc) => renameId(d)) as never,
};

function renameId(d: Doc): Doc {
  const out: Doc = {};
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined) continue;
    out[k === "_id" ? "id" : k] = normalizeId(v);
  }
  return out;
}

/** MongoDB ObjectIds in old test code become their hex strings (the ids we keep). */
function normalizeId(v: unknown): unknown {
  if (
    v &&
    typeof v === "object" &&
    typeof (v as { toHexString?: unknown }).toHexString === "function"
  )
    return (v as { toHexString(): string }).toHexString();
  return v;
}

const SPECS: Record<string, TableSpec> = {
  user: { model: "user", mapper: dbm.users as MapperLike },
  account: { model: "account" },
  session: { model: "session" },
  verification: { model: "verification" },
  rateLimit: { model: "rateLimit" },
  auth_attempts: { model: "authAttempt" },
  staff_roles: { model: "staffRole", mapper: dbm.staffRoles as MapperLike },
  session_roles: { model: "sessionRole", mapper: dbm.sessionRoles as MapperLike },
  sellers: { model: "seller", mapper: dbm.sellers as MapperLike },
  seller_identities: { model: "sellerIdentity", mapper: dbm.sellerIdentities as MapperLike },
  stores: { model: "store", mapper: dbm.stores as MapperLike },
  products: { model: "product", mapper: dbm.products as MapperLike, include: dbm.PRODUCT_INCLUDE },
  orders: { model: "order", mapper: dbm.orders as MapperLike, include: dbm.ORDER_INCLUDE },
  reviews: { model: "review", mapper: dbm.reviews as MapperLike },
  notifications: { model: "notification", mapper: dbm.notifications as MapperLike },
  conversations: { model: "conversation", mapper: dbm.conversations as MapperLike },
  messages: { model: "message", mapper: dbm.messages as MapperLike },
  email_outbox: { model: "emailJob", mapper: dbm.emailOutbox as MapperLike },
  preowned_listings: { model: "preOwnedListing", mapper: dbm.preowned as MapperLike },
  blood_requests: { model: "bloodRequest", mapper: dbm.bloodRequests as MapperLike },
  donor_profiles: { model: "donorProfile", mapper: dbm.donors as MapperLike },
  bashalagbe_listings: { model: "bashaListing", mapper: dbm.basha as MapperLike },
  reports: { model: "report", mapper: dbm.reports as MapperLike },
  complaints: { model: "complaint", mapper: dbm.complaints as MapperLike },
  marketplace_events: { model: "marketplaceEvent", mapper: dbm.events as MapperLike },
  platform_invoices: { model: "platformInvoice", mapper: dbm.invoices as MapperLike },
  payment_submissions: {
    model: "paymentSubmission",
    mapper: dbm.paymentSubmissions as MapperLike,
  },
  featured_promotions: { model: "promotion", mapper: dbm.promotions as MapperLike },
  payment_config: { model: "paymentConfig", mapper: dbm.paymentConfig as MapperLike },
  payment_audit_log: { model: "paymentAudit", mapper: dbm.paymentAudit as MapperLike },
  admin_audit_log: { model: "adminAudit", mapper: dbm.adminAudit as MapperLike },
  api_rate_limits: { model: "apiRateLimit" },
  store_follows: { model: "storeFollow", mapper: dbm.storeFollows as MapperLike },
  billing_runs: { model: "billingRun" },
  site_config: { model: "siteConfig", mapper: dbm.siteConfig as MapperLike },
  user_presence: { model: "userPresence", mapper: dbm.presence as MapperLike },
};

/** The old `col.*()` accessors, by their MongoDB collection names. */
function collections() {
  const c =
    <T = AnyDoc>(name: string) =>
    () =>
      byCollectionName(name) as TestCollection<T>;
  return {
    staffRoles: c<DocOf<typeof dbm.staffRoles>>("staff_roles"),
    sessionRoles: c<DocOf<typeof dbm.sessionRoles>>("session_roles"),
    sellers: c<DocOf<typeof dbm.sellers>>("sellers"),
    sellerIdentities: c<DocOf<typeof dbm.sellerIdentities>>("seller_identities"),
    stores: c<DocOf<typeof dbm.stores>>("stores"),
    products: c<DocOf<typeof dbm.products>>("products"),
    orders: c<DocOf<typeof dbm.orders>>("orders"),
    reviews: c<DocOf<typeof dbm.reviews>>("reviews"),
    notifications: c<DocOf<typeof dbm.notifications>>("notifications"),
    conversations: c<DocOf<typeof dbm.conversations>>("conversations"),
    messages: c<DocOf<typeof dbm.messages>>("messages"),
    emailOutbox: c<DocOf<typeof dbm.emailOutbox>>("email_outbox"),
    users: c<DocOf<typeof dbm.users>>("user"),
    preowned: c<DocOf<typeof dbm.preowned>>("preowned_listings"),
    bloodRequests: c<DocOf<typeof dbm.bloodRequests>>("blood_requests"),
    donors: c<DocOf<typeof dbm.donors>>("donor_profiles"),
    basha: c<DocOf<typeof dbm.basha>>("bashalagbe_listings"),
    reports: c<DocOf<typeof dbm.reports>>("reports"),
    complaints: c<DocOf<typeof dbm.complaints>>("complaints"),
    events: c<DocOf<typeof dbm.events>>("marketplace_events"),
    invoices: c<DocOf<typeof dbm.invoices>>("platform_invoices"),
    paymentSubmissions: c<DocOf<typeof dbm.paymentSubmissions>>("payment_submissions"),
    promotions: c<DocOf<typeof dbm.promotions>>("featured_promotions"),
    paymentConfig: c<DocOf<typeof dbm.paymentConfig>>("payment_config"),
    paymentAudit: c<DocOf<typeof dbm.paymentAudit>>("payment_audit_log"),
    adminAudit: c<DocOf<typeof dbm.adminAudit>>("admin_audit_log"),
    apiRateLimits: c("api_rate_limits"),
    storeFollows: c<DocOf<typeof dbm.storeFollows>>("store_follows"),
    billingRuns: c("billing_runs"),
    siteConfig: c<DocOf<typeof dbm.siteConfig>>("site_config"),
    presence: c<DocOf<typeof dbm.presence>>("user_presence"),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyDoc = any;

type DocOf<M> = M extends { doc(row: object): infer T } ? T : AnyDoc;

export interface TestCollection<T = AnyDoc> {
  findOne(
    filter?: Filter,
    opts?: { sort?: Record<string, 1 | -1>; projection?: object },
  ): Promise<T | null>;
  find(
    filter?: Filter,
    opts?: { projection?: object; sort?: Record<string, 1 | -1> },
  ): TestCursor<T>;
  countDocuments(filter?: Filter): Promise<number>;
  insertOne(doc: object): Promise<{ insertedId: unknown }>;
  insertMany(docs: readonly object[]): Promise<{ insertedCount: number }>;
  updateOne(filter: Filter, update: Doc, opts?: { upsert?: boolean }): Promise<UpdateResult>;
  updateMany(filter: Filter, update: Doc): Promise<UpdateResult>;
  deleteOne(filter: Filter): Promise<{ deletedCount: number }>;
  deleteMany(filter?: Filter): Promise<{ deletedCount: number }>;
}
interface UpdateResult {
  matchedCount: number;
  modifiedCount: number;
  upsertedCount: number;
}
interface TestCursor<T = AnyDoc> {
  sort(spec: Record<string, 1 | -1>): TestCursor<T>;
  limit(n: number): TestCursor<T>;
  skip(n: number): TestCursor<T>;
  project(p: object): TestCursor<T>;
  toArray(): Promise<T[]>;
}

// ---- Parent rows for fixtures -------------------------------------------------------------
//
// MongoDB never checked references, so older fixtures insert a store without its seller or a
// review without its order. PostgreSQL does. For fixtures only, a missing parent is created as
// a minimal placeholder (ON CONFLICT DO NOTHING, so a real row always wins). Placeholder stores
// are "pending" and placeholder orders "cancelled" with a zero total, so they never show up in
// a catalogue, an earnings sum or a bill.

const STUB_AT = new Date("2020-01-01T00:00:00Z");

async function ensureSeller(id: string, userId: string | undefined, university: string) {
  if (await dbm.db().seller.findUnique({ where: { id }, select: { id: true } })) return;
  // One seller per account: an account that already has one gets a placeholder account id.
  const taken =
    userId !== undefined &&
    (await dbm.db().seller.findUnique({ where: { user_id: userId }, select: { id: true } }));
  await dbm.db().seller.createMany({
    data: [
      {
        id,
        user_id: userId && !taken ? userId : `stub-user-${id}`,
        university_slug: university,
        full_name: "Fixture Seller",
        email: `stub-${id}@example.invalid`,
        phone: "",
        department: "",
        batch: "",
        status: "approved",
        created_at: STUB_AT,
        updated_at: STUB_AT,
      },
    ],
    skipDuplicates: true,
  });
}

async function ensureStore(id: string, university: string) {
  if (await dbm.db().store.findUnique({ where: { id }, select: { id: true } })) return;
  const sellerId = `stub-seller-${id}`;
  await ensureSeller(sellerId, undefined, university);
  await dbm.db().store.createMany({
    data: [
      {
        id,
        seller_id: sellerId,
        user_id: `stub-user-${sellerId}`,
        university_slug: university,
        name: "Fixture Store",
        description: "",
        category: "others",
        contact_number: "",
        status: "pending",
        created_at: STUB_AT,
        updated_at: STUB_AT,
      },
    ],
    skipDuplicates: true,
  });
}

async function ensureOrder(id: string, buyerId: string, productId: string | undefined) {
  if (await dbm.db().order.findUnique({ where: { id }, select: { id: true } })) return;
  const product = productId
    ? await dbm.db().product.findUnique({
        where: { id: productId },
        select: { store_id: true, university_slug: true },
      })
    : null;
  const storeId = product?.store_id ?? "stub-store";
  const university = product?.university_slug ?? "diu";
  await ensureStore(storeId, university);
  const store = (await dbm.db().store.findUnique({
    where: { id: storeId },
    select: { seller_id: true, user_id: true },
  }))!;
  await dbm.db().order.createMany({
    data: [
      {
        id,
        buyer_id: buyerId,
        store_id: storeId,
        seller_id: store.seller_id,
        seller_user_id: store.user_id,
        university_slug: university,
        customer_name: "Fixture Buyer",
        customer_phone: "",
        delivery_address: "",
        note: "",
        subtotal: 0,
        shipping_fee: 0,
        total: 0,
        status: "cancelled",
        created_at: STUB_AT,
        updated_at: STUB_AT,
      },
    ],
    skipDuplicates: true,
  });
}

const STORE_CHILDREN = new Set([
  "products",
  "orders",
  "store_follows",
  "platform_invoices",
  "payment_submissions",
  "featured_promotions",
]);

// ---- Required columns for fixtures ------------------------------------------------------
//
// MongoDB accepted partial documents; older fixtures insert only the fields a test cares
// about. For fixtures only, a missing NOT NULL column without a database default gets a
// neutral value of its type ("" / 0 / false / now / {}), so the row can exist at all.

const requiredCache = new Map<string, { column: string; type: string }[]>();

async function requiredColumns(table: string) {
  let cols = requiredCache.get(table);
  if (!cols) {
    cols = await dbm.db().$queryRaw<{ column: string; type: string }[]>`
      SELECT column_name AS "column", data_type AS "type" FROM information_schema.columns
       WHERE table_schema = current_schema() AND table_name = ${table}
         AND is_nullable = 'NO' AND column_default IS NULL AND column_name <> 'id'`;
    requiredCache.set(table, cols);
  }
  return cols;
}

function neutralValue(column: string, type: string): unknown {
  if (column === "university_slug") return "diu";
  if (/char|text/.test(type)) return "";
  if (/int/.test(type)) return 1; // counts such as donors_needed must be positive
  if (/numeric|double|real/.test(type)) return 0;
  if (type === "boolean") return false;
  if (/timestamp|date/.test(type)) return new Date();
  if (/json/.test(type)) return {};
  if (type === "ARRAY") return [];
  return "";
}

async function fillRequired(name: string, d: Doc) {
  if (name === "orders" && d["items"] === undefined) d["items"] = [];
  if (name === "products" && d["variants"] === undefined) d["variants"] = [];
  for (const { column, type } of await requiredColumns(name))
    if (d[column] === undefined) d[column] = neutralValue(column, type);
}

async function stubParents(name: string, d: Doc) {
  const university = typeof d["university_slug"] === "string" ? d["university_slug"] : "diu";
  if (name === "stores" && typeof d["seller_id"] === "string") {
    const userId = typeof d["user_id"] === "string" ? d["user_id"] : undefined;
    await ensureSeller(d["seller_id"], userId, university);
  }
  if (STORE_CHILDREN.has(name) && typeof d["store_id"] === "string")
    await ensureStore(d["store_id"], university);
  if (name === "orders" && typeof d["seller_id"] === "string")
    await ensureSeller(d["seller_id"], d["seller_user_id"] as string | undefined, university);
  if (name === "reviews" && typeof d["order_id"] === "string")
    await ensureOrder(
      d["order_id"],
      String(d["buyer_id"] ?? "stub-buyer"),
      d["product_id"] as string | undefined,
    );
}

function byCollectionName(name: string): TestCollection {
  const spec = SPECS[name];
  if (!spec) throw new Error(`pgTestDb: no table for collection "${name}"`);
  const mapper = spec.mapper ?? plainMapper;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const delegate = () => (dbm.db() as any)[spec.model];

  const all = async (): Promise<Doc[]> => {
    const rows: object[] = await delegate().findMany(spec.include ? { include: spec.include } : {});
    return rows.map((r) => mapper.doc(r) as Doc);
  };
  const matching = async (filter: Filter = {}) => (await all()).filter((d) => matches(d, filter));

  const insert = async (doc: Doc) => {
    const d = { ...doc, _id: normalizeId(doc["_id"]) };
    await fillRequired(name, d);
    await stubParents(name, d);
    await delegate().create({ data: mapper.data(d as never) });
    return d["_id"];
  };

  const write = async (before: Doc, after: Doc) => {
    const changed: Doc = {};
    for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (k === "_id") continue;
      if (!sameValue(before[k], after[k])) changed[k] = k in after ? after[k] : null;
    }
    if (Object.keys(changed).length === 0) return false;
    await delegate().update({ where: { id: before["_id"] }, data: mapper.patch(changed as never) });
    return true;
  };

  const update = async (filter: Filter, upd: Doc, many: boolean, upsert = false) => {
    const found = await matching(filter);
    const targets = many ? found : found.slice(0, 1);
    let modified = 0;
    for (const doc of targets) {
      const next = structuredClone(doc);
      applyUpdate(next, upd, false);
      if (await write(doc, next)) modified++;
    }
    if (targets.length === 0 && upsert) {
      const doc: Doc = {};
      for (const [k, v] of Object.entries(filter))
        if (!k.startsWith("$") && !isOperatorObject(v)) setPath(doc, k, normalizeId(v));
      applyUpdate(doc, upd, true);
      await insert(doc);
      return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 };
    }
    return { matchedCount: targets.length, modifiedCount: modified, upsertedCount: 0 };
  };

  const remove = async (filter: Filter, many: boolean) => {
    const found = await matching(filter);
    const targets = many ? found : found.slice(0, 1);
    if (targets.length)
      await delegate().deleteMany({ where: { id: { in: targets.map((d) => d["_id"]) } } });
    return { deletedCount: targets.length };
  };

  const cursor = (
    filter: Filter,
    opts?: { projection?: object; sort?: Record<string, 1 | -1> },
  ) => {
    let sortSpec = opts?.sort;
    let lim = 0;
    let skp = 0;
    let projection = opts?.projection;
    const c: TestCursor = {
      sort: (s) => ((sortSpec = s), c),
      limit: (n) => ((lim = n), c),
      skip: (n) => ((skp = n), c),
      project: (p) => ((projection = p), c),
      async toArray() {
        let docs = await matching(filter);
        if (sortSpec) docs.sort(compareBy(sortSpec));
        docs = docs.slice(skp, lim ? skp + lim : undefined);
        return projection ? docs.map((d) => project(d, projection!)) : docs;
      },
    };
    return c;
  };

  return {
    async findOne(filter = {}, opts) {
      return (await cursor(filter, opts).limit(1).toArray())[0] ?? null;
    },
    find: (filter = {}, opts) => cursor(filter, opts),
    countDocuments: async (filter = {}) => (await matching(filter)).length,
    insertOne: async (doc) => ({ insertedId: await insert(doc as Doc) }),
    async insertMany(docs) {
      for (const d of docs) await insert(d as Doc);
      return { insertedCount: docs.length };
    },
    updateOne: (filter, upd, opts) => update(filter, upd, false, opts?.upsert),
    updateMany: (filter, upd) => update(filter, upd, true),
    deleteOne: (filter) => remove(filter, false),
    deleteMany: (filter = {}) => remove(filter, true),
  };
}

// ---- Query matching (MongoDB semantics for the operators tests use) --------------------

const isOperatorObject = (v: unknown): v is Doc =>
  !!v &&
  typeof v === "object" &&
  !Array.isArray(v) &&
  !(v instanceof Date) &&
  !(v instanceof RegExp) &&
  Object.keys(v).length > 0 &&
  Object.keys(v).every((k) => k.startsWith("$"));

/** Every value at a dotted path, descending into arrays like MongoDB does. */
function valuesAt(doc: unknown, path: string[]): unknown[] {
  if (path.length === 0) return [doc];
  if (doc === null || doc === undefined) return [undefined];
  const [head, ...rest] = path;
  if (Array.isArray(doc)) {
    if (/^\d+$/.test(head!)) return valuesAt(doc[Number(head)], rest);
    return doc.flatMap((el) => valuesAt(el, path));
  }
  if (typeof doc !== "object") return [undefined];
  return valuesAt((doc as Doc)[head!], rest);
}

function scalar(v: unknown): unknown {
  v = normalizeId(v);
  if (v instanceof Date) return v.getTime();
  return v;
}

function sameValue(a: unknown, b: unknown): boolean {
  a = scalar(a);
  b = scalar(b);
  if (a === b) return true;
  if ((a === null || a === undefined) && (b === null || b === undefined)) return false;
  if (typeof a === "object" && typeof b === "object" && a && b)
    return JSON.stringify(a) === JSON.stringify(b);
  return false;
}

/** `value` (one candidate at the path) equals `wanted`, arrays matching by element. */
function eqMatch(value: unknown, wanted: unknown): boolean {
  if (wanted instanceof RegExp) return typeof value === "string" && wanted.test(value);
  if (wanted === null) return value === null || value === undefined;
  if (Array.isArray(value) && !Array.isArray(wanted))
    return value.some((v) => sameValue(v, wanted));
  return sameValue(value, wanted);
}

function cmp(a: unknown, b: unknown): number | null {
  const x = scalar(a);
  const y = scalar(b);
  if (x === null || x === undefined || y === null || y === undefined) return null;
  if (typeof x !== typeof y) return null;
  return x < y ? -1 : x > y ? 1 : 0;
}

function opMatch(values: unknown[], op: string, arg: unknown, whole: Doc): boolean {
  switch (op) {
    case "$eq":
      return values.some((v) => eqMatch(v, arg));
    case "$ne":
      return !values.some((v) => eqMatch(v, arg));
    case "$in":
      return (arg as unknown[]).some((a) => values.some((v) => eqMatch(v, a)));
    case "$nin":
      return !(arg as unknown[]).some((a) => values.some((v) => eqMatch(v, a)));
    case "$gt":
    case "$gte":
    case "$lt":
    case "$lte":
      return values.some((v) => {
        const c = cmp(v, arg);
        if (c === null) return false;
        return op === "$gt" ? c > 0 : op === "$gte" ? c >= 0 : op === "$lt" ? c < 0 : c <= 0;
      });
    case "$exists":
      return values.some((v) => v !== undefined) === !!arg;
    case "$regex": {
      const rx =
        arg instanceof RegExp ? arg : new RegExp(String(arg), String(whole["$options"] ?? ""));
      return values.some((v) => typeof v === "string" && rx.test(v));
    }
    case "$options":
      return true;
    case "$not":
      return !fieldMatch(values, arg);
    case "$size":
      return values.some((v) => Array.isArray(v) && v.length === arg);
    case "$elemMatch":
      return values.some(
        (v) =>
          Array.isArray(v) &&
          v.some((el) =>
            isOperatorObject(arg) ? fieldMatch([el], arg) : matches(el as Doc, arg as Filter),
          ),
      );
    default:
      throw new Error(`pgTestDb: unsupported query operator ${op}`);
  }
}

function fieldMatch(values: unknown[], cond: unknown): boolean {
  if (isOperatorObject(cond))
    return Object.entries(cond).every(([op, arg]) => opMatch(values, op, arg, cond));
  return values.some((v) => eqMatch(v, cond));
}

export function matches(doc: Doc, filter: Filter): boolean {
  return Object.entries(filter).every(([key, cond]) => {
    if (key === "$and") return (cond as Filter[]).every((f) => matches(doc, f));
    if (key === "$or") return (cond as Filter[]).some((f) => matches(doc, f));
    if (key === "$nor") return !(cond as Filter[]).some((f) => matches(doc, f));
    if (key.startsWith("$")) throw new Error(`pgTestDb: unsupported query operator ${key}`);
    return fieldMatch(valuesAt(doc, key.split(".")), cond);
  });
}

function compareBy(spec: Record<string, 1 | -1>) {
  return (a: Doc, b: Doc) => {
    for (const [k, dir] of Object.entries(spec)) {
      const x = scalar(valuesAt(a, k.split("."))[0]);
      const y = scalar(valuesAt(b, k.split("."))[0]);
      const xn = x === null || x === undefined;
      const yn = y === null || y === undefined;
      let c = 0;
      if (xn || yn) c = xn && yn ? 0 : xn ? -1 : 1;
      else c = (x as number) < (y as number) ? -1 : (x as number) > (y as number) ? 1 : 0;
      if (c) return c * dir;
    }
    return 0;
  };
}

function project(doc: Doc, projection: object): Doc {
  const spec = projection as Record<string, unknown>;
  const include = Object.entries(spec).filter(([, v]) => v === 1 || v === true);
  if (include.length === 0) {
    const out = { ...doc };
    for (const [k, v] of Object.entries(spec)) if (v === 0 || v === false) delete out[k];
    return out;
  }
  const out: Doc = {};
  if (spec["_id"] !== 0) out["_id"] = doc["_id"];
  for (const [k] of include) {
    const v = valuesAt(doc, k.split("."))[0];
    if (v !== undefined) setPath(out, k, v);
  }
  return out;
}

// ---- Updates ---------------------------------------------------------------------------

function setPath(doc: Doc, path: string, value: unknown) {
  const parts = path.split(".");
  let cur: Doc = doc;
  for (const p of parts.slice(0, -1)) {
    if (cur[p] === null || cur[p] === undefined || typeof cur[p] !== "object") cur[p] = {};
    cur = cur[p] as Doc;
  }
  cur[parts.at(-1)!] = value;
}

function getPath(doc: Doc, path: string): unknown {
  return valuesAt(doc, path.split("."))[0];
}

function unsetPath(doc: Doc, path: string) {
  const parts = path.split(".");
  let cur: unknown = doc;
  for (const p of parts.slice(0, -1)) {
    if (!cur || typeof cur !== "object") return;
    cur = (cur as Doc)[p];
  }
  if (cur && typeof cur === "object") delete (cur as Doc)[parts.at(-1)!];
}

function applyUpdate(doc: Doc, upd: Doc, inserting: boolean) {
  const ops = Object.keys(upd);
  if (!ops.every((k) => k.startsWith("$"))) {
    // A replacement document.
    for (const k of Object.keys(doc)) if (k !== "_id") delete doc[k];
    Object.assign(doc, upd);
    return;
  }
  for (const [op, fields] of Object.entries(upd)) {
    for (const [path, value] of Object.entries(fields as Doc)) {
      switch (op) {
        case "$set":
          setPath(doc, path, value);
          break;
        case "$setOnInsert":
          if (inserting) setPath(doc, path, value);
          break;
        case "$unset":
          unsetPath(doc, path);
          break;
        case "$inc":
          setPath(doc, path, Number(getPath(doc, path) ?? 0) + Number(value));
          break;
        case "$push":
        case "$addToSet": {
          const list = [...((getPath(doc, path) as unknown[] | undefined) ?? [])];
          const add =
            value && typeof value === "object" && "$each" in (value as Doc)
              ? ((value as Doc)["$each"] as unknown[])
              : [value];
          for (const v of add)
            if (op === "$push" || !list.some((x) => sameValue(x, v))) list.push(v);
          setPath(doc, path, list);
          break;
        }
        case "$pull": {
          const list = (getPath(doc, path) as unknown[] | undefined) ?? [];
          setPath(
            doc,
            path,
            list.filter((x) => !eqMatch(x, value)),
          );
          break;
        }
        default:
          throw new Error(`pgTestDb: unsupported update operator ${op}`);
      }
    }
  }
}
