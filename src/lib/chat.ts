import { useEffect } from "react";
import { useQuery, type QueryClient } from "@tanstack/react-query";
import type {
  ChatConversation as ChatConversationT,
  ChatMessage as ChatMessageT,
} from "@shared/types";
import { api, ApiError, apiPost, isNetworkError } from "@/lib/api";

export type ChatConversation = ChatConversationT;
export type ChatMessage = ChatMessageT;

/** Open (or create) the buyer's conversation for a product. Returns the conversation id. */
export async function openProductChat(productId: string, university: string): Promise<string> {
  const { id } = await apiPost<{ id: string }>("/chat/open", { product_id: productId, university });
  return id;
}

export async function sendChatMessage(conversationId: string, body: string): Promise<void> {
  await apiPost(`/chat/conversations/${conversationId}/messages`, { body });
}

export async function markChatRead(conversationId: string): Promise<void> {
  await apiPost(`/chat/conversations/${conversationId}/read`);
}

/**
 * Mark a conversation read: its unread count drops to 0 in every badge immediately,
 * then the server is told and the counts are re-fetched to confirm.
 */
export async function markChatReadEverywhere(qc: QueryClient, conversationId: string) {
  qc.setQueriesData<Record<string, number>>({ queryKey: ["chat-unread"] }, (old) => {
    if (!old || !old[conversationId]) return old;
    const next = { ...old };
    delete next[conversationId];
    return next;
  });
  try {
    await markChatRead(conversationId);
  } finally {
    void qc.invalidateQueries({ queryKey: ["chat-unread"] });
  }
}

/** Buyer inbox: all own conversations, newest activity first. */
export function useBuyerConversations(userId: string | undefined) {
  return useQuery({
    queryKey: ["chat-conversations", "buyer", userId],
    enabled: !!userId,
    refetchInterval: 10_000,
    queryFn: () => api<ChatConversation[]>("/chat/conversations?role=buyer"),
  });
}

/** Seller inbox: only conversations where the buyer has sent the first message. */
export function useSellerConversations(userId: string | undefined) {
  return useQuery({
    queryKey: ["chat-conversations", "seller", userId],
    enabled: !!userId,
    refetchInterval: 10_000,
    queryFn: () => api<ChatConversation[]>("/chat/conversations?role=seller"),
  });
}

/**
 * One conversation. Resolves to `null` only when the API says it doesn't exist or
 * isn't the viewer's (404/403); any other failure (offline, server error) stays an
 * error so the page can offer a retry instead of claiming the chat is gone.
 */
export function useConversation(conversationId: string | undefined, userId?: string) {
  return useQuery({
    queryKey: ["chat-conversation", conversationId, userId],
    enabled: !!conversationId,
    // keeps the other person's online status fresh while the thread is open
    refetchInterval: 15_000,
    retry: (count, err) =>
      (isNetworkError(err) || !(err instanceof ApiError && err.status < 500)) && count < 2,
    queryFn: async () => {
      try {
        return await api<ChatConversation>(`/chat/conversations/${conversationId}`);
      } catch (err) {
        if (err instanceof ApiError && (err.status === 403 || err.status === 404)) return null;
        throw err;
      }
    },
  });
}

const MODULE_KINDS = new Set(["preowned", "blood_request", "donor", "basha"]);

/**
 * Where a participant reads a conversation (the API enforces who is a participant):
 * - "inbox": the personal inbox (/chat) — the person who started it, and the owner
 *   of a Pre-Owned / blood / donor / BashaLagbe post someone messaged about;
 * - "seller": the store dashboard — the store owner of a Marketplace product chat;
 * - "none": not a participant.
 */
export function conversationPlace(
  conversation: Pick<ChatConversation, "buyer_id" | "seller_user_id" | "kind">,
  userId: string,
): "inbox" | "seller" | "none" {
  if (conversation.buyer_id === userId) return "inbox";
  if (conversation.seller_user_id === userId)
    return conversation.kind && MODULE_KINDS.has(conversation.kind) ? "inbox" : "seller";
  return "none";
}

export function useChatMessages(conversationId: string | undefined) {
  return useQuery({
    queryKey: ["chat-messages", conversationId],
    enabled: !!conversationId,
    refetchInterval: 6_000,
    queryFn: () => api<ChatMessage[]>(`/chat/conversations/${conversationId}/messages`),
  });
}

/** Unread message counts per conversation for the current user. */
/**
 * Unread counts per conversation for one inbox — "personal" (/chat) or "seller"
 * (seller dashboard) — so a badge never counts messages its inbox doesn't show.
 */
export function useUnreadChatCounts(userId: string | undefined, inbox: "personal" | "seller") {
  return useQuery({
    queryKey: ["chat-unread", inbox, userId],
    enabled: !!userId,
    refetchInterval: 10_000,
    refetchOnWindowFocus: true,
    queryFn: () => api<Record<string, number>>(`/chat/unread?inbox=${inbox}`),
  });
}

/** Total unread messages in an inbox (0 when there are none or while loading). */
export function useUnreadChatTotal(userId: string | undefined, inbox: "personal" | "seller") {
  const { data } = useUnreadChatCounts(userId, inbox);
  return data ? Object.values(data).reduce((sum, n) => sum + (n > 0 ? n : 0), 0) : 0;
}

/**
 * Tell the server this person stopped looking (tab hidden, page closed, signing out),
 * so they show as offline right away instead of after the heartbeat window. Best
 * effort: if it never arrives, they still go offline when the heartbeats stop.
 */
export function sendPresenceAway(): void {
  try {
    if (typeof navigator !== "undefined" && navigator.sendBeacon?.("/api/chat/presence/away"))
      return;
    void fetch("/api/chat/presence/away", {
      method: "POST",
      credentials: "same-origin",
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // ignore: presence is best effort
  }
}

/** While signed in, report "away" whenever the tab is hidden or the page goes away. */
export function usePresenceAway(userId: string | undefined) {
  useEffect(() => {
    if (!userId) return;
    const onHide = () => {
      if (document.visibilityState === "hidden") sendPresenceAway();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", sendPresenceAway);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", sendPresenceAway);
    };
  }, [userId]);
}

/** "Online", "Active 5 min ago", … for the chat header. Never claims online without a fresh heartbeat. */
export function presenceLabel(p: ChatConversation["other_presence"], now = Date.now()): string {
  if (p?.online) return "Online";
  if (!p?.last_seen_at) return "Offline";
  const mins = Math.max(0, Math.round((now - new Date(p.last_seen_at).getTime()) / 60_000));
  if (mins < 1) return "Active just now";
  if (mins < 60) return `Active ${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `Active ${hours} h ago`;
  const days = Math.round(hours / 24);
  return days < 7 ? `Active ${days} d ago` : "Offline";
}

/** Open (or reuse) the buyer's general chat with a store. Returns the conversation id. */
export async function openStoreChat(storeId: string): Promise<string> {
  const { id } = await apiPost<{ id: string }>("/chat/open-store", { store_id: storeId });
  return id;
}
