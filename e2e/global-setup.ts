import { request, type APIRequestContext } from "@playwright/test";
import { MongoClient } from "mongodb";
import {
  ACCOUNTS,
  BASE,
  CLOUD_NAME,
  DB_NAME,
  MONGO_URI,
  PASSWORD,
  PRODUCT,
  STORE,
  assertLocalMongo,
} from "./env";

/**
 * Starts every run from an empty local database, then creates through the real API:
 * an admin, an approved seller with one product, and a seller whose store waits for
 * approval. The buyer signs up in the browser test itself.
 */
export default async function globalSetup(): Promise<void> {
  assertLocalMongo(MONGO_URI);
  const client = new MongoClient(MONGO_URI);
  await client.connect();
  try {
    const db = client.db(DB_NAME);
    // Only ever the throwaway e2e database on this machine.
    await db.dropDatabase();

    const admin = await signUp(ACCOUNTS.admin);
    // ADMIN_EMAILS accounts must also have a verified e-mail before the console opens.
    await db
      .collection("user")
      .updateOne({ email: ACCOUNTS.admin.email }, { $set: { emailVerified: true } });

    const seller = await signUp(ACCOUNTS.seller);
    const sellerId = await userId(seller);
    const storeId = await openStore(seller, sellerId, STORE.name, "221-15-1001");
    // This seller already answered the one-time "Set Up Your Store" prompt.
    await ok(seller.post("/api/seller/store/setup-prompt"));
    await ok(admin.post(`/api/admin/stores/${storeId}/status`, { data: { status: "approved" } }));
    await ok(
      seller.post("/api/seller/products", {
        data: {
          name: PRODUCT.name,
          category: "Electronics",
          price: PRODUCT.price,
          condition: "new",
          stock: 5,
          description: "A warm LED desk lamp for late-night study.",
          images: [
            `https://res.cloudinary.com/${CLOUD_NAME}/image/upload/v1/campuscart/product/${sellerId}/lamp.jpg`,
            `https://res.cloudinary.com/${CLOUD_NAME}/image/upload/v1/campuscart/product/${sellerId}/lamp-side.jpg`,
            `https://res.cloudinary.com/${CLOUD_NAME}/image/upload/v1/campuscart/product/${sellerId}/lamp-box.jpg`,
          ],
        },
      }),
    );

    const pending = await signUp(ACCOUNTS.pendingSeller);
    await openStore(pending, await userId(pending), STORE.pending, "221-15-1002");

    await Promise.all([admin, seller, pending].map((r) => r.dispose()));
  } finally {
    await client.close();
  }
}

async function ok(res: Promise<import("@playwright/test").APIResponse>) {
  const r = await res;
  if (!r.ok()) throw new Error(`${r.url()} → ${r.status()} ${await r.text()}`);
  return r;
}

/** A signed-in API client for a new account (cookies kept per client). */
async function signUp(account: { email: string; name: string }): Promise<APIRequestContext> {
  const ctx = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
  await ok(
    ctx.post("/api/auth/sign-up/email", {
      data: {
        email: account.email,
        password: PASSWORD,
        confirmPassword: PASSWORD,
        name: account.name,
        phone: "01711000000",
      },
    }),
  );
  return ctx;
}

const userId = async (ctx: APIRequestContext) =>
  ((await (await ok(ctx.get("/api/me"))).json()) as { id: string }).id;

async function openStore(ctx: APIRequestContext, uid: string, name: string, studentId: string) {
  await ok(
    ctx.post("/api/seller/account", {
      data: {
        university_slug: "diu",
        full_name: `${name} Owner`,
        phone: "01711111111",
        department: "CSE",
        batch: "Batch 60",
        student_id: studentId,
        student_id_image: `campuscart/student-id/${uid}/card`,
      },
    }),
  );
  const r = await ok(
    ctx.post("/api/seller/store", {
      data: {
        name,
        description: "Student store used by the browser tests.",
        category: "Electronics",
        contact_number: "01711111111",
      },
    }),
  );
  return ((await r.json()) as { id: string }).id;
}
