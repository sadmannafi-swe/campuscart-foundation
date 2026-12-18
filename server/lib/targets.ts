import type { Moderation, ReportTarget } from "../../shared/types";
import { basha, bloodRequests, db, donors, preowned } from "./db";

/** What the reports, messaging and admin code need to know about a module record. */
export interface TargetInfo {
  owner_id: string;
  university_slug: string;
  moderation: Moderation;
  title: string;
  subtitle: string;
  image: string | null;
  /** Price or rent for listings; 0 for blood requests and donor profiles. */
  amount: number;
  /** Whether new conversations may start about it (e.g. not for sold or cancelled items). */
  open: boolean;
}

const fmtDate = (d: Date) => d.toISOString().slice(0, 10);

export async function getTarget(kind: ReportTarget, id: string): Promise<TargetInfo | null> {
  switch (kind) {
    case "preowned": {
      const d = preowned.maybe(await db().preOwnedListing.findUnique({ where: { id } }));
      return d
        ? {
            owner_id: d.owner_id,
            university_slug: d.university_slug,
            moderation: d.moderation,
            title: d.title,
            subtitle: `Pre-Owned · ${d.location}`,
            image: d.images[0] ?? null,
            amount: d.price,
            open: d.status === "available",
          }
        : null;
    }
    case "blood_request": {
      const d = bloodRequests.maybe(await db().bloodRequest.findUnique({ where: { id } }));
      return d
        ? {
            owner_id: d.owner_id,
            university_slug: d.university_slug,
            moderation: d.moderation,
            title: `${d.blood_group} blood needed`,
            subtitle: `${d.hospital_name} · needed ${fmtDate(d.needed_on)}`,
            image: null,
            amount: 0,
            open: d.status === "active",
          }
        : null;
    }
    case "donor": {
      const d = donors.maybe(await db().donorProfile.findUnique({ where: { id } }));
      return d
        ? {
            owner_id: d.owner_id,
            university_slug: d.university_slug,
            moderation: d.moderation,
            title: `${d.blood_group} donor`,
            subtitle: `Blood donor · ${d.location}`,
            image: null,
            amount: 0,
            open: d.availability === "available",
          }
        : null;
    }
    case "basha": {
      const d = basha.maybe(await db().bashaListing.findUnique({ where: { id } }));
      return d
        ? {
            owner_id: d.owner_id,
            university_slug: d.university_slug,
            moderation: d.moderation,
            title: d.title,
            subtitle: `BashaLagbe · ${d.area}`,
            image: d.images[0] ?? null,
            amount: d.rent,
            open: d.status === "available",
          }
        : null;
    }
  }
}

/** A module record as admin moderation reads it. */
export type ModuleRecord = Record<string, unknown> & { _id: string; owner_id: string };

/** The table behind each module, for admin moderation (list, hide/show, delete). */
export interface ModuleTable {
  /** Newest first. */
  list(limit: number): Promise<ModuleRecord[]>;
  /** False when there is no such record. */
  setModeration(id: string, moderation: Moderation): Promise<boolean>;
  /** False when there is no such record. */
  remove(id: string): Promise<boolean>;
}

/** The subset of a Prisma model delegate this needs (all four module tables have it). */
interface ModuleDelegate {
  findMany(args: { orderBy: { created_at: "desc" }; take: number }): Promise<object[]>;
  updateMany(args: {
    where: { id: string };
    data: { moderation: Moderation; updated_at: Date };
  }): Promise<{ count: number }>;
  deleteMany(args: { where: { id: string } }): Promise<{ count: number }>;
}

function moduleTableOf(delegate: ModuleDelegate, toDoc: (row: object) => object): ModuleTable {
  return {
    list: async (limit) =>
      (await delegate.findMany({ orderBy: { created_at: "desc" }, take: limit })).map(
        (r) => toDoc(r) as ModuleRecord,
      ),
    setModeration: async (id, moderation) =>
      (await delegate.updateMany({ where: { id }, data: { moderation, updated_at: new Date() } }))
        .count > 0,
    remove: async (id) => (await delegate.deleteMany({ where: { id } })).count > 0,
  };
}

export function moduleTable(kind: ReportTarget): ModuleTable {
  switch (kind) {
    case "preowned":
      return moduleTableOf(db().preOwnedListing as unknown as ModuleDelegate, preowned.doc);
    case "blood_request":
      return moduleTableOf(db().bloodRequest as unknown as ModuleDelegate, bloodRequests.doc);
    case "donor":
      return moduleTableOf(db().donorProfile as unknown as ModuleDelegate, donors.doc);
    case "basha":
      return moduleTableOf(db().bashaListing as unknown as ModuleDelegate, basha.doc);
  }
}
