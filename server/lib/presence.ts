import { db } from "./db";

/**
 * Who is active right now, for the chat screens. The browser already polls the unread
 * counts (every 10 s) and the open thread (every 6 s) while the tab is visible, and
 * stops when the tab is hidden; each of those signed-in requests is a heartbeat, so
 * presence costs no extra requests. A person is online only while their last heartbeat
 * is younger than ONLINE_WINDOW_MS: closing the tab, losing the network or signing out
 * stops the heartbeats and they show as offline within that window. Hiding the tab or
 * signing out also sends an explicit "away" so it shows at once.
 */
export const ONLINE_WINDOW_MS = 45_000;
/** At most one heartbeat write per user per instance in this interval. */
const WRITE_EVERY_MS = 15_000;

const lastWrite = new Map<string, number>();

export async function touchPresence(userId: string, now = Date.now()): Promise<void> {
  const prev = lastWrite.get(userId);
  if (prev !== undefined && now - prev < WRITE_EVERY_MS) return;
  lastWrite.set(userId, now);
  if (lastWrite.size > 5000) lastWrite.clear();
  const set = { last_seen_at: new Date(now), online_until: new Date(now + ONLINE_WINDOW_MS) };
  await db().userPresence.upsert({
    where: { id: userId },
    create: { id: userId, ...set },
    update: set,
  });
}

/** The tab was hidden or the person signed out: offline now, "last seen" kept. */
export async function markAway(userId: string, now = Date.now()): Promise<void> {
  lastWrite.delete(userId);
  const set = { last_seen_at: new Date(now), online_until: new Date(now) };
  await db().userPresence.upsert({
    where: { id: userId },
    create: { id: userId, ...set },
    update: set,
  });
}

export interface PresenceInfo {
  online: boolean;
  last_seen_at: string | null;
}

/** Presence of several people in one query (no N+1). */
export async function presenceOf(
  userIds: string[],
  now = Date.now(),
): Promise<Map<string, PresenceInfo>> {
  const ids = [...new Set(userIds.filter(Boolean))];
  const out = new Map<string, PresenceInfo>();
  if (ids.length === 0) return out;
  const rows = await db().userPresence.findMany({ where: { id: { in: ids } } });
  for (const r of rows) {
    out.set(r.id, {
      online: r.online_until.getTime() > now,
      last_seen_at: r.last_seen_at.toISOString(),
    });
  }
  return out;
}

export const OFFLINE: PresenceInfo = { online: false, last_seen_at: null };

/** For tests: forget the per-instance write throttle. */
export function resetPresenceThrottle() {
  lastWrite.clear();
}
