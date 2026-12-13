/**
 * Account types and administrative roles. One signed-in identity (one Gmail address)
 * can be a Buyer (every account), a Seller (has a store) and at most one of Admin or
 * Moderator. Switching between them never signs anyone in again: the server checks
 * every switch against the roles the account really has, and every protected API checks
 * the account's role itself.
 */

export const ACCOUNT_ROLES = ["buyer", "seller", "admin", "moderator"] as const;
export type AccountRole = (typeof ACCOUNT_ROLES)[number];

export const STAFF_ROLES = ["admin", "moderator"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const ACCOUNT_ROLE_LABELS: Record<AccountRole, string> = {
  buyer: "Buyer",
  seller: "Seller",
  admin: "Admin",
  moderator: "Moderator",
};

/** Where each account type starts. */
export const ROLE_HOME: Record<AccountRole, string> = {
  buyer: "/",
  seller: "/sell/dashboard",
  admin: "/ccadmingo",
  moderator: "/ccadmingo",
};

export const isStaffRole = (r: unknown): r is StaffRole => r === "admin" || r === "moderator";

/** GET /api/account/roles */
export interface AccountRoles {
  /** Every account type this identity has, Buyer first. */
  roles: AccountRole[];
  /** The account type this session is using. */
  active: AccountRole;
  /** The administrative role, and whether its profile still has to be completed. */
  staff: { role: StaffRole; profile_required: boolean } | null;
}

export const STAFF_AFFILIATIONS = ["student", "faculty", "staff", "other"] as const;
export type StaffAffiliation = (typeof STAFF_AFFILIATIONS)[number];
export const STAFF_AFFILIATION_LABELS: Record<StaffAffiliation, string> = {
  student: "Student",
  faculty: "Faculty member",
  staff: "University staff",
  other: "Other",
};

/** The administrative profile an Admin or Moderator completes before using the panel. */
export interface StaffProfile {
  full_name: string;
  /** Bangladesh mobile number, 01XXXXXXXXX */
  phone: string;
  university_slug: string;
  department: string;
  affiliation: StaffAffiliation;
  /** Student or employee ID: private (the person and Admins only). */
  id_number: string;
}

/** GET /api/account/staff/profile */
export interface StaffProfileState {
  role: StaffRole;
  completed: boolean;
  /** Saved profile, or the Buyer profile's details to confirm. */
  profile: Partial<StaffProfile>;
}

export const BD_MOBILE = /^01[3-9]\d{8}$/;

export type StaffProfileCheck = { value: StaffProfile } | { error: string };

const text = (v: unknown) =>
  typeof v === "string" ? v.normalize("NFC").replace(/\s+/g, " ").trim() : "";

/** Checks a submitted administrative profile (the API checks it again). */
export function checkStaffProfile(
  raw: Partial<Record<keyof StaffProfile, unknown>>,
  universities: readonly string[],
): StaffProfileCheck {
  const full_name = text(raw.full_name);
  if (full_name.length < 2 || full_name.length > 80)
    return { error: "Enter your full name (2 to 80 characters)." };
  const phone = text(raw.phone)
    .replace(/[\s-]/g, "")
    .replace(/^\+?88/, "");
  if (!BD_MOBILE.test(phone))
    return { error: "Enter an 11-digit mobile number, e.g. 01712345678." };
  const university_slug = text(raw.university_slug);
  if (!universities.includes(university_slug)) return { error: "Choose your university." };
  const department = text(raw.department);
  if (department.length < 2 || department.length > 80)
    return { error: "Enter your department (2 to 80 characters)." };
  const affiliation = text(raw.affiliation) as StaffAffiliation;
  if (!STAFF_AFFILIATIONS.includes(affiliation))
    return { error: "Choose how you're connected to the university." };
  const id_number = text(raw.id_number);
  if (!/^[A-Za-z0-9/-]{3,30}$/.test(id_number))
    return { error: "Enter your student or employee ID (3 to 30 letters, digits, - or /)." };
  return { value: { full_name, phone, university_slug, department, affiliation, id_number } };
}

/** A row on the Administrative Roles page. */
export interface StaffMember {
  user_id: string;
  name: string;
  email: string;
  role: StaffRole;
  /** null for roles given before role history existed */
  assigned_at: string | null;
  assigned_by_name: string | null;
  status: "active" | "profile_pending";
  profile: StaffProfile | null;
  is_you: boolean;
}

/** An ended role (removed, resigned, or replaced by a promotion). */
export interface StaffHistoryEntry {
  user_id: string;
  name: string;
  email: string;
  role: StaffRole;
  status: "removed" | "resigned" | "replaced";
  assigned_at: string | null;
  ended_at: string | null;
  ended_by_name: string | null;
  note: string | null;
}

export interface StaffRoster {
  admins: StaffMember[];
  moderators: StaffMember[];
  history: StaffHistoryEntry[];
}

/** A seller on the Administrative Roles page. */
export interface StaffSellerRow {
  user_id: string;
  seller_name: string;
  email: string;
  store_id: string;
  store_name: string;
  university_slug: string;
  category: string;
  status: string;
  product_count: number;
  created_at: string;
  approved_at: string | null;
}

export interface StaffSellerList {
  sellers: StaffSellerRow[];
  total: number;
  page: number;
  page_size: number;
}

/** GET /api/admin/roles/candidates?q= — an existing account an Admin can give a role. */
export interface RoleCandidate {
  id: string;
  name: string;
  email: string;
  joined_at: string | null;
  /** How the account signs in. */
  sign_in: ("password" | "google")[];
  store_name: string | null;
  staff_role: StaffRole | null;
  banned: boolean;
  /** Has a sign-in method and no ban (the API checks again on assignment). */
  eligible: boolean;
}

/** GET /api/account/role-notices — "You are now an Admin" until read or dismissed. */
export interface RoleNotice {
  id: string;
  role: StaffRole;
  title: string;
  body: string;
  created_at: string;
}
