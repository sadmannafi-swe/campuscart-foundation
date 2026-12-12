import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { NOT_HIDDEN } from "../lib/productVisibility";
import { REPORT_TARGETS, type ChatKind } from "../../shared/types";
import { col, toApi, type ConversationDoc } from "../lib/db";
import { publicOwners } from "../lib/modules";
import { getTarget } from "../lib/targets";
import { markAway, OFFLINE, presenceOf, touchPresence } from "../lib/presence";
import {
  badRequest,
  forbidden,
  HttpError,
  marketplaceParam,
  me,
  newId,
  notFound,
  parse,
  requireUser,
} from "../lib/http";

export const chatRouter = Router();
// Sign-in applies to this router's own paths only, so unknown /api paths answer 404.
chatRouter.use("/chat", requireUser);

async function participantConversation(id: string, userId: string): Promise<ConversationDoc> {
  const c = await col.conversations().findOne({ _id: id });
  if (!c) throw notFound("Conversation not found");
  if (c.buyer_id !== userId && c.seller_user_id !== userId)
    throw forbidden("You are not part of this conversation");
  return c;
}

/** Open (or reuse) the buyer's conversation about a product. */
chatRouter.post("/chat/open", async (req, res) => {
  const u = me(req);
  const { product_id, university } = parse(
    z.object({ product_id: z.string().uuid(), university: z.string() }),
    req.body,
  );
  const marketplace = marketplaceParam(university);
  const product = await col
    .products()
    .findOne({ _id: product_id, is_active: true, university_slug: marketplace, ...NOT_HIDDEN });
  const store = product
    ? await col.stores().findOne({ _id: product.store_id, status: "approved" })
    : null;
  if (!product || !store) throw badRequest("This product is no longer available");
  if (store.user_id === u.id) throw badRequest("You cannot chat about your own product");

  const existing = await col.conversations().findOne({ buyer_id: u.id, product_id });
  if (existing) return res.json({ id: existing._id });

  const userDoc = await col
    .users()
    .findOne({ _id: ObjectId.isValid(u.id) ? new ObjectId(u.id) : u.id } as never, {
      projection: { name: 1 },
    });
  const doc: ConversationDoc = {
    _id: newId(),
    product_id,
    store_id: store._id,
    seller_user_id: store.user_id,
    buyer_id: u.id,
    university_slug: product.university_slug,
    product_name: product.name,
    product_price: product.price,
    product_image: product.images[0] ?? null,
    buyer_name: String(userDoc?.["name"] ?? "").trim() || "CampusCart buyer",
    first_message_at: null,
    last_message_at: null,
    last_message_preview: "",
    created_at: new Date(),
  };
  try {
    await col.conversations().insertOne(doc);
    return res.status(201).json({ id: doc._id });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      const again = await col.conversations().findOne({ buyer_id: u.id, product_id });
      if (again) return res.json({ id: again._id });
    }
    throw err;
  }
});

/**
 * Open (or reuse) a conversation about a Pre-Owned listing, blood request, donor
 * profile or BashaLagbe listing. The person who starts it is the "buyer" side, the
 * owner is the "seller" side, so the existing rules apply: the owner can reply only
 * after the first message.
 */
chatRouter.post("/chat/open-context", async (req, res) => {
  const u = me(req);
  const { kind, id } = parse(
    z.object({ kind: z.enum(REPORT_TARGETS), id: z.string().uuid() }),
    req.body,
  );
  const target = await getTarget(kind, id);
  if (!target || target.moderation !== "visible") throw notFound("This is no longer available");
  if (target.owner_id === u.id) throw badRequest("This is your own post");
  const key = `${kind}:${id}`;
  const existing = await col.conversations().findOne({ buyer_id: u.id, product_id: key });
  if (existing) return res.json({ id: existing._id });
  if (!target.open) throw badRequest("This is no longer open for new messages");

  const userDoc = await col
    .users()
    .findOne({ _id: ObjectId.isValid(u.id) ? new ObjectId(u.id) : u.id } as never, {
      projection: { name: 1 },
    });
  const doc: ConversationDoc = {
    _id: newId(),
    kind,
    context_id: id,
    context_subtitle: target.subtitle,
    product_id: key,
    store_id: "",
    seller_user_id: target.owner_id,
    buyer_id: u.id,
    university_slug: target.university_slug,
    product_name: target.title,
    product_price: target.amount,
    product_image: target.image,
    buyer_name: String(userDoc?.["name"] ?? "").trim() || "CampusCart student",
    first_message_at: null,
    last_message_at: null,
    last_message_preview: "",
    created_at: new Date(),
  };
  try {
    await col.conversations().insertOne(doc);
    return res.status(201).json({ id: doc._id });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      const again = await col.conversations().findOne({ buyer_id: u.id, product_id: key });
      if (again) return res.json({ id: again._id });
    }
    throw err;
  }
});

const MODULE_KINDS: ChatKind[] = ["preowned", "blood_request", "donor", "basha"];
const isModuleKind = (k: ChatKind | undefined) => !!k && MODULE_KINDS.includes(k);

/** Open (or reuse) the buyer's general conversation with an approved store. */
chatRouter.post("/chat/open-store", async (req, res) => {
  const u = me(req);
  const { store_id } = parse(z.object({ store_id: z.string().uuid() }), req.body);
  const store = await col.stores().findOne({ _id: store_id, status: "approved" });
  if (!store) throw badRequest("This store isn't available");
  if (store.user_id === u.id) throw badRequest("This is your own store");
  const key = `store:${store._id}`;
  const existing = await col.conversations().findOne({ buyer_id: u.id, product_id: key });
  if (existing) return res.json({ id: existing._id });
  const userDoc = await col
    .users()
    .findOne({ _id: ObjectId.isValid(u.id) ? new ObjectId(u.id) : u.id } as never, {
      projection: { name: 1 },
    });
  const doc: ConversationDoc = {
    _id: newId(),
    kind: "store",
    context_id: store._id,
    context_subtitle: null,
    product_id: key,
    store_id: store._id,
    seller_user_id: store.user_id,
    buyer_id: u.id,
    university_slug: store.university_slug,
    product_name: store.name,
    product_price: 0,
    product_image: store.logo_path,
    buyer_name: String(userDoc?.["name"] ?? "").trim() || "CampusCart buyer",
    first_message_at: null,
    last_message_at: null,
    last_message_preview: "",
    created_at: new Date(),
  };
  try {
    await col.conversations().insertOne(doc);
    return res.status(201).json({ id: doc._id });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      const again = await col.conversations().findOne({ buyer_id: u.id, product_id: key });
      if (again) return res.json({ id: again._id });
    }
    throw err;
  }
});

/**
 * Adds the owner's public name to module conversations, for the person who started
 * them, and whether the other participant is active right now (one query each).
 */
async function withOwnerNames(list: ConversationDoc[], viewerId: string) {
  const moduleRows = list.filter((c) => isModuleKind(c.kind));
  const otherOf = (c: ConversationDoc) => (c.buyer_id === viewerId ? c.seller_user_id : c.buyer_id);
  const [owners, presence] = await Promise.all([
    publicOwners(moduleRows.map((c) => c.seller_user_id)),
    presenceOf(list.map(otherOf)),
  ]);
  return list.map((c) => ({
    ...toApi(c),
    kind: c.kind ?? "product",
    owner_name: isModuleKind(c.kind) ? owners.get(c.seller_user_id)?.name : null,
    other_presence: presence.get(otherOf(c)) ?? OFFLINE,
  }));
}

/**
 * Which conversations each inbox shows. Seller inbox (dashboard) = Marketplace product
 * chats only. The personal inbox (/chat) holds the user's own chats plus module chats
 * others started about the user's posts. Unread counts use the same filters, so a
 * badge only ever counts messages the user can open from where the badge points.
 */
function inboxFilter(userId: string, inbox: "personal" | "seller") {
  return inbox === "seller"
    ? { seller_user_id: userId, first_message_at: { $ne: null }, kind: { $nin: MODULE_KINDS } }
    : {
        $or: [
          { buyer_id: userId },
          { seller_user_id: userId, kind: { $in: MODULE_KINDS }, first_message_at: { $ne: null } },
        ],
      };
}

chatRouter.get("/chat/conversations", async (req, res) => {
  const u = me(req);
  const filter = inboxFilter(u.id, req.query["role"] === "seller" ? "seller" : "personal");
  const list = await col
    .conversations()
    .find(filter)
    .sort({ last_message_at: -1, created_at: -1 })
    .limit(200)
    .toArray();
  res.json(await withOwnerNames(list, u.id));
});

chatRouter.get("/chat/conversations/:id", async (req, res) => {
  const u = me(req);
  const c = await participantConversation(req.params["id"]!, u.id);
  res.json((await withOwnerNames([c], u.id))[0]);
});

chatRouter.get("/chat/conversations/:id/messages", async (req, res) => {
  const u = me(req);
  const c = await participantConversation(req.params["id"]!, u.id);
  await touchPresence(u.id);
  const list = await col
    .messages()
    .find({ conversation_id: c._id })
    .sort({ created_at: 1 })
    .limit(500)
    .toArray();
  res.json(list.map((m) => toApi(m)));
});

chatRouter.post("/chat/conversations/:id/messages", async (req, res) => {
  const u = me(req);
  const { body } = parse(
    z.object({ body: z.string().trim().min(1, "Message cannot be empty").max(1000) }),
    req.body,
  );
  const c = await participantConversation(req.params["id"]!, u.id);
  const role = c.buyer_id === u.id ? "buyer" : "seller";
  if (role === "seller" && !c.first_message_at) {
    throw new HttpError(409, "Sellers can only reply after the buyer sends the first message");
  }
  const now = new Date();
  const id = newId();
  await col.messages().insertOne({
    _id: id,
    conversation_id: c._id,
    sender_id: u.id,
    sender_role: role,
    body,
    read_at: null,
    created_at: now,
  });
  await col.conversations().updateOne(
    { _id: c._id },
    {
      $set: {
        last_message_at: now,
        last_message_preview: body.slice(0, 120),
        first_message_at: c.first_message_at ?? now,
      },
    },
  );
  if (role === "buyer" && !c.first_message_at) await sendAutoReply(c, now);
  res.status(201).json({ id });
});

/**
 * The store's auto-reply, once per conversation, right after the buyer's first message.
 * Only Marketplace product chats (stores), only when the seller switched it on. The
 * conversation is claimed with a compare-and-set and the message carries a unique key,
 * so concurrent first messages can never produce two auto-replies.
 */
async function sendAutoReply(c: ConversationDoc, after: Date) {
  if (isModuleKind(c.kind) || !c.store_id) return;
  const store = await col
    .stores()
    .findOne({ _id: c.store_id }, { projection: { auto_reply: 1, user_id: 1 } });
  const ar = store?.auto_reply;
  if (!store || !ar?.enabled || !ar.message.trim() || store.user_id !== c.seller_user_id) return;
  const claimed = await col
    .conversations()
    .updateOne(
      { _id: c._id, auto_replied_at: { $in: [null] } },
      { $set: { auto_replied_at: after } },
    );
  if (claimed.modifiedCount !== 1) return;
  const at = new Date(after.getTime() + 1); // always listed after the buyer's message
  try {
    await col.messages().insertOne({
      _id: newId(),
      conversation_id: c._id,
      sender_id: c.seller_user_id,
      sender_role: "seller",
      body: ar.message.replaceAll("{buyer_name}", c.buyer_name || "there").slice(0, 1200),
      read_at: null,
      created_at: at,
      auto_reply: true,
      auto_reply_key: c._id,
    });
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) throw err;
  }
}

chatRouter.post("/chat/conversations/:id/read", async (req, res) => {
  const u = me(req);
  const c = await participantConversation(req.params["id"]!, u.id);
  await col
    .messages()
    .updateMany(
      { conversation_id: c._id, read_at: null, sender_id: { $ne: u.id } },
      { $set: { read_at: new Date() } },
    );
  res.json({ ok: true });
});

/**
 * Unread message counts per conversation for the current user, for one inbox:
 * `?inbox=personal` (/chat) or `?inbox=seller` (seller dashboard); both when omitted.
 * Only messages from the other person that haven't been read count.
 */
chatRouter.get("/chat/unread", async (req, res) => {
  const u = me(req);
  // The unread poll runs only while a tab is visible: it doubles as the heartbeat.
  await touchPresence(u.id);
  const inbox = req.query["inbox"];
  const filter =
    inbox === "personal" || inbox === "seller"
      ? inboxFilter(u.id, inbox)
      : { $or: [inboxFilter(u.id, "personal"), inboxFilter(u.id, "seller")] };
  const convs = await col
    .conversations()
    .find(filter, { projection: { _id: 1 } })
    .toArray();
  const rows = await col
    .messages()
    .aggregate<{ _id: string; n: number }>([
      {
        $match: {
          conversation_id: { $in: convs.map((c) => c._id) },
          read_at: null,
          sender_id: { $ne: u.id },
        },
      },
      { $group: { _id: "$conversation_id", n: { $sum: 1 } } },
    ])
    .toArray();
  res.json(Object.fromEntries(rows.map((r) => [r._id, r.n])));
});

/** The tab was hidden or the person is signing out: show them offline right away. */
chatRouter.post("/chat/presence/away", async (req, res) => {
  await markAway(me(req).id);
  res.json({ ok: true });
});
