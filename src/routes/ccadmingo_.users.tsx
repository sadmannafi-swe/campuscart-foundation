import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Ban,
  Loader2,
  Search,
  ShieldCheck,
  ShieldOff,
  UserRoundCheck,
} from "lucide-react";
import { toast } from "sonner";
import {
  BAN_DURATIONS_DAYS,
  type AdminAuditEntry,
  type AdminUserDetail,
  type AdminUserList,
  type AdminUserRow,
} from "@shared/types";
import { AdminGate } from "@/components/admin/AdminGate";
import { AdminOnly } from "@/components/admin/AdminOnly";
import { useStaffRole } from "@/lib/roles";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, apiPost } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { storeStatusMeta } from "@/lib/seller";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/ccadmingo_/users")({
  // ?q= pre-fills the search (links from a seller's report about a buyer).
  validateSearch: (s: Record<string, unknown>): { q?: string } =>
    typeof s["q"] === "string" && s["q"] ? { q: s["q"].slice(0, 100) } : {},
  head: () => ({
    meta: [{ title: "Users — CampusCart Admin" }, { name: "robots", content: "noindex, nofollow" }],
  }),
  component: () => (
    <AdminGate>
      {/* Admins only: Moderators see a notice (and the API answers 403). */}
      <AdminOnly>
        <AdminUsersPage />
      </AdminOnly>
    </AdminGate>
  ),
});

type RoleFilter = "" | "admin" | "moderator" | "user";
type StatusFilter = "" | "active" | "banned";

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

const ACTION_LABELS: Record<string, string> = {
  user_ban: "Banned",
  user_unban: "Ban lifted",
  user_role_admin: "Made admin",
  user_role_user: "Admin role removed",
  staff_add_admin: "Made Admin",
  staff_add_moderator: "Made Moderator",
  staff_remove_moderator: "Moderator role removed",
  staff_resign_admin: "Resigned as Admin",
  staff_resign_moderator: "Resigned as Moderator",
};

function Pills<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex gap-1.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-full px-3 py-1.5 text-xs font-semibold transition-colors",
            value === o.value
              ? "bg-primary text-primary-foreground"
              : "bg-muted text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function UserBadges({ u }: { u: AdminUserRow }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {(u.role === "admin" || u.role === "moderator") && (
        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
          {u.role === "admin" ? "Admin" : "Moderator"}
        </span>
      )}
      {u.banned && (
        <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-semibold text-destructive">
          Banned{u.ban_expires ? ` until ${day(u.ban_expires)}` : ""}
        </span>
      )}
      {!u.email_verified && (
        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
          E-mail not confirmed
        </span>
      )}
      {u.store && (
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-[11px] font-semibold",
            storeStatusMeta[u.store.status].className,
          )}
        >
          Seller · {storeStatusMeta[u.store.status].label}
        </span>
      )}
    </div>
  );
}

function AdminUsersPage() {
  const { q: initial = "" } = Route.useSearch();
  const [text, setText] = useState(initial);
  const [q, setQ] = useState(initial);
  const [role, setRole] = useState<RoleFilter>("");
  const [status, setStatus] = useState<StatusFilter>("");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);

  // Search as you type, without a request per keystroke.
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(text.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [text]);

  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (role) params.set("role", role);
  if (status) params.set("status", status);
  params.set("page", String(page));
  const { data, isLoading, isError, isFetching } = useQuery({
    queryKey: ["admin-users", q, role, status, page],
    queryFn: () => api<AdminUserList>(`/admin/users?${params.toString()}`),
    placeholderData: (prev) => prev,
  });
  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:py-8">
        <Link
          to="/ccadmingo"
          className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" /> Admin console
        </Link>
        <h1 className="font-display text-2xl font-semibold">Users</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Find accounts, suspend abusive ones and manage who can use the admin console. Every change
          is recorded with your name.
        </p>

        <div className="mt-5 space-y-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Search by name, e-mail or account id"
              aria-label="Search users"
              className="pl-9"
              maxLength={100}
            />
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <Pills<RoleFilter>
              label="Role"
              value={role}
              onChange={(v) => {
                setRole(v);
                setPage(1);
              }}
              options={[
                { value: "", label: "All roles" },
                { value: "admin", label: "Admins" },
                { value: "moderator", label: "Moderators" },
                { value: "user", label: "Users" },
              ]}
            />
            <Pills<StatusFilter>
              label="Status"
              value={status}
              onChange={(v) => {
                setStatus(v);
                setPage(1);
              }}
              options={[
                { value: "", label: "Any status" },
                { value: "active", label: "Active" },
                { value: "banned", label: "Banned" },
              ]}
            />
          </div>
        </div>

        {isLoading && (
          <div className="mt-8 grid place-items-center">
            <Loader2 className="size-5 animate-spin text-primary" aria-label="Loading" />
          </div>
        )}
        {isError && (
          <p className="card-surface mt-5 p-6 text-center text-sm text-destructive">
            Couldn't load users. Please try again.
          </p>
        )}
        {data && (
          <>
            <p className="mt-5 text-xs text-muted-foreground" aria-live="polite">
              {data.total === 0
                ? "No accounts match."
                : `${data.total.toLocaleString("en-US")} account${data.total === 1 ? "" : "s"}`}
              {isFetching && " · updating…"}
            </p>
            <ul className="mt-2 space-y-2">
              {data.users.map((u) => (
                <li key={u.id} className="card-surface flex items-start justify-between gap-3 p-4">
                  <div className="min-w-0 space-y-1">
                    <p className="truncate text-sm font-semibold">{u.name || "No name"}</p>
                    <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                    <UserBadges u={u} />
                    {u.created_at && (
                      <p className="text-[11px] text-muted-foreground">
                        Joined {day(u.created_at)}
                      </p>
                    )}
                  </div>
                  <Button size="sm" variant="outline" onClick={() => setOpenId(u.id)}>
                    Manage
                  </Button>
                </li>
              ))}
            </ul>
            {pages > 1 && (
              <nav className="mt-4 flex items-center justify-between" aria-label="Pages">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </Button>
                <span className="text-xs text-muted-foreground">
                  Page {data.page} of {pages}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= pages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </nav>
            )}
          </>
        )}
      </div>
      <UserDialog id={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}

function AuditList({ entries }: { entries: AdminAuditEntry[] }) {
  if (entries.length === 0)
    return <p className="text-xs text-muted-foreground">No admin actions on this account yet.</p>;
  return (
    <ol className="space-y-2">
      {entries.map((e) => (
        <li key={e.id} className="rounded-lg bg-muted/60 p-2.5 text-xs">
          <p className="font-semibold">
            {ACTION_LABELS[e.action] ?? e.action}{" "}
            <span className="font-normal text-muted-foreground">
              by {e.actor_name} · {dateTime(e.created_at)}
            </span>
          </p>
          {e.note && <p className="mt-0.5 text-muted-foreground">{e.note}</p>}
        </li>
      ))}
    </ol>
  );
}

function UserDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { user: viewer } = useAuth();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<"view" | "ban" | "role">("view");
  const [reason, setReason] = useState("");
  const [duration, setDuration] = useState<string>("");

  useEffect(() => {
    setMode("view");
    setReason("");
    setDuration("");
  }, [id]);

  const { data: u, isLoading } = useQuery({
    queryKey: ["admin-user", id],
    queryFn: () => api<AdminUserDetail>(`/admin/users/${id}`),
    enabled: !!id,
  });

  const done = (message: string) => {
    toast.success(message);
    setMode("view");
    void queryClient.invalidateQueries({ queryKey: ["admin-users"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-user", id] });
  };
  const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not update.");

  const ban = useMutation({
    mutationFn: () =>
      apiPost(`/admin/users/${id}/ban`, {
        reason: reason.trim(),
        duration_days: duration ? Number(duration) : null,
      }),
    onSuccess: () => done("Account banned. Its sessions have ended."),
    onError: fail,
  });
  const unban = useMutation({
    mutationFn: () => apiPost(`/admin/users/${id}/unban`, {}),
    onSuccess: () => done("Ban lifted."),
    onError: fail,
  });
  const setRole = useMutation({
    mutationFn: (role: "admin" | "user") => apiPost(`/admin/users/${id}/role`, { role }),
    onSuccess: (_d, role) => done(role === "admin" ? "Now an admin." : "Moderator role removed."),
    onError: fail,
  });

  const self = !!u && viewer?.id === u.id;
  const viewerRole = useStaffRole();
  const busy = ban.isPending || unban.isPending || setRole.isPending;

  return (
    <Dialog open={!!id} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{u?.name || "Account"}</DialogTitle>
          <DialogDescription>{u?.email ?? "Loading…"}</DialogDescription>
        </DialogHeader>
        {isLoading || !u ? (
          <div className="grid place-items-center py-8">
            <Loader2 className="size-5 animate-spin text-primary" aria-label="Loading" />
          </div>
        ) : (
          <div className="space-y-4">
            <UserBadges u={u} />
            {u.banned && u.ban_reason && (
              <p className="rounded-lg bg-destructive/10 p-3 text-xs text-destructive">
                Ban reason: {u.ban_reason}
              </p>
            )}
            <dl className="grid grid-cols-2 gap-2 rounded-xl bg-muted/60 p-3 text-xs">
              <Detail label="Phone" value={u.phone || "—"} />
              <Detail label="Department" value={u.department || "—"} />
              <Detail label="Batch" value={u.batch || "—"} />
              <Detail label="Joined" value={u.created_at ? day(u.created_at) : "—"} />
              <Detail
                label="Orders placed"
                value={`${u.orders.confirmed} open · ${u.orders.delivered} delivered · ${u.orders.cancelled} cancelled`}
              />
              <Detail label="Signed in on" value={`${u.active_sessions} device(s)`} />
              {u.store && <Detail label="Store" value={u.store.name} />}
            </dl>

            {mode === "view" && (
              <div className="flex flex-wrap gap-2">
                {u.banned ? (
                  <Button size="sm" disabled={busy} onClick={() => unban.mutate()}>
                    <UserRoundCheck className="mr-1.5 size-4" aria-hidden="true" /> Lift ban
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={busy || self || u.role !== "user"}
                    onClick={() => setMode("ban")}
                  >
                    <Ban className="mr-1.5 size-4" aria-hidden="true" /> Ban account
                  </Button>
                )}
                {viewerRole !== "admin" || u.role === "admin" ? null : u.role === "moderator" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || self}
                    onClick={() => setMode("role")}
                  >
                    <ShieldOff className="mr-1.5 size-4" aria-hidden="true" /> Remove Moderator
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || u.banned || !u.email_verified}
                    onClick={() => setMode("role")}
                  >
                    <ShieldCheck className="mr-1.5 size-4" aria-hidden="true" /> Make admin
                  </Button>
                )}
              </div>
            )}
            {mode === "view" && (self || u.admin_by_config || u.role !== "user") && (
              <p className="text-xs text-muted-foreground">
                {self
                  ? "You can't ban yourself or change your own role."
                  : u.admin_by_config
                    ? "This address is listed in ADMIN_EMAILS, so its admin role is managed in Vercel."
                    : u.role === "admin"
                      ? "Admins can't be banned or removed by another Admin: an Admin stops being one only by resigning."
                      : "Moderators can't be banned: remove the Moderator role first."}
              </p>
            )}

            {mode === "ban" && (
              <form
                className="space-y-3 rounded-xl border border-destructive/30 p-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  ban.mutate();
                }}
              >
                <p className="text-sm font-semibold">Ban this account</p>
                <p className="text-xs text-muted-foreground">
                  It is signed out everywhere and can't sign in until the ban ends. Its store,
                  listings and orders aren't changed.
                </p>
                <div className="space-y-1.5">
                  <Label htmlFor="ban-reason">Reason (kept in the audit log)</Label>
                  <Textarea
                    id="ban-reason"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    maxLength={300}
                    rows={3}
                    required
                    minLength={5}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ban-duration">How long</Label>
                  <select
                    id="ban-duration"
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="">Until an admin lifts it</option>
                    {BAN_DURATIONS_DAYS.map((d) => (
                      <option key={d} value={d}>
                        {d} day{d === 1 ? "" : "s"}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex gap-2">
                  <Button
                    type="submit"
                    size="sm"
                    variant="destructive"
                    disabled={busy || reason.trim().length < 5}
                  >
                    {ban.isPending && <Loader2 className="mr-1.5 size-4 animate-spin" />}
                    Ban account
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setMode("view")}>
                    Cancel
                  </Button>
                </div>
              </form>
            )}

            {mode === "role" && (
              <div className="space-y-3 rounded-xl border p-3">
                <p className="text-sm font-semibold">
                  {u.role === "moderator"
                    ? "Remove the Moderator role?"
                    : "Make this account an admin?"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {u.role === "moderator"
                    ? "They lose access to the admin console straight away."
                    : "Admins can approve sellers, see student IDs, ban accounts and verify payments."}
                </p>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() => setRole.mutate(u.role === "moderator" ? "user" : "admin")}
                  >
                    {setRole.isPending && <Loader2 className="mr-1.5 size-4 animate-spin" />}
                    Confirm
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setMode("view")}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}

            <section aria-labelledby="user-history">
              <h3 id="user-history" className="mb-2 text-sm font-semibold">
                Admin history
              </h3>
              <AuditList entries={u.audit} />
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="break-words font-medium">{value}</dd>
    </div>
  );
}
