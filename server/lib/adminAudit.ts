import type { Request } from "express";
import type { AdminAuditEntry } from "../../shared/types";
import { db } from "./db";
import { me, newId } from "./http";
import { logError } from "./log";
import { publicOwners } from "./modules";

/**
 * Who did what in the admin console. Best effort: a failed log write is reported
 * but never undoes the action. Notes are short and never hold secrets or student IDs.
 */
export async function logAdmin(
  req: Request,
  action: string,
  target_type: string,
  target_id: string | null,
  note: string | null = null,
): Promise<void> {
  await writeAdminAudit(me(req).id, action, target_type, target_id, note);
}

/** Same as logAdmin, for actions with no request (system promotions, scripts). */
export async function writeAdminAudit(
  actor_id: string,
  action: string,
  target_type: string,
  target_id: string | null,
  note: string | null = null,
): Promise<void> {
  try {
    await db().adminAudit.create({
      data: {
        id: newId(),
        actor_id,
        action,
        target_type,
        target_id,
        note: note ? note.slice(0, 300) : null,
        created_at: new Date(),
      },
    });
  } catch (err) {
    logError("admin-audit", err, "write failed:");
  }
}

/** The latest admin actions on one record, newest first, with the admins' names. */
export async function auditFor(
  target_type: string,
  target_id: string,
  limit = 50,
): Promise<AdminAuditEntry[]> {
  const rows = await db().adminAudit.findMany({
    where: { target_type, target_id },
    orderBy: { created_at: "desc" },
    take: limit,
  });
  const names = await publicOwners(rows.map((r) => r.actor_id).filter((id) => !isSystemActor(id)));
  return rows.map((r) => ({
    id: r.id,
    actor_id: r.actor_id,
    actor_name: isSystemActor(r.actor_id)
      ? "CampusCart (automatic)"
      : (names.get(r.actor_id)?.name ?? "Admin"),
    action: r.action,
    note: r.note,
    created_at: r.created_at.toISOString(),
  }));
}

/** Actors that aren't a person: "system:…" (automatic) and "cli:…" (owner scripts). */
export const isSystemActor = (id: string) => id.startsWith("system:") || id.startsWith("cli:");
