import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Loader2, Search, ShieldCheck, UserMinus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import {
  STAFF_AFFILIATION_LABELS,
  type RoleCandidate,
  type StaffMember,
  type StaffRole,
  type StaffRoster,
  type StaffSellerList,
} from "@shared/roles";
import { universityBySlug } from "@shared/universities";
import { AdminGate } from "@/components/admin/AdminGate";
import { AdminOnly } from "@/components/admin/AdminOnly";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, apiPost } from "@/lib/api";
import { storeStatusMeta, type StoreStatus } from "@/lib/seller";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/ccadmingo_/roles")({
  head: () => ({
    meta: [
      { title: "Administrative Roles — CampusCart Admin" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: () => (
    <AdminGate>
      <AdminOnly>
        <RolesPage />
      </AdminOnly>
    </AdminGate>
  ),
});

type Tab = "admins" | "moderators" | "sellers" | "history";
const TABS: { id: Tab; label: string }[] = [
  { id: "admins", label: "Admins" },
  { id: "moderators", label: "Moderators" },
  { id: "sellers", label: "Sellers" },
  { id: "history", label: "History" },
];

const day = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
    : "Before role history";

function RolesPage() {
  const [tab, setTab] = useState<Tab>("admins");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const roster = useQuery({
    queryKey: ["admin-roles", query],
    queryFn: () =>
      api<StaffRoster>(`/admin/roles${query ? `?q=${encodeURIComponent(query)}` : ""}`),
    placeholderData: keepPreviousData,
  });
  const r = roster.data;

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto w-full max-w-3xl px-4 py-8">
        <Link
          to="/ccadmingo"
          className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" /> Console
        </Link>
        <h1 className="text-xl font-semibold">Administrative Roles</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Give an existing CampusCart account the Admin or Moderator role, remove Moderators, and
          review Admins, Moderators and Sellers. Admins can't be removed — an Admin stops being one
          only by resigning.
        </p>

        <AddStaff />

        <form
          className="mt-5 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(q.trim());
          }}
        >
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name, e-mail, store…"
            aria-label="Search"
          />
          <Button type="submit" variant="outline">
            <Search className="size-4" aria-hidden="true" /> Search
          </Button>
        </form>

        <div className="mt-4 flex gap-2 overflow-x-auto" role="tablist">
          {TABS.map((t) => {
            const n =
              t.id === "admins"
                ? r?.admins.length
                : t.id === "moderators"
                  ? r?.moderators.length
                  : t.id === "history"
                    ? r?.history.length
                    : undefined;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={cn(
                  "shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors",
                  tab === t.id
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground",
                )}
              >
                {t.label}
                {n !== undefined && ` (${n})`}
              </button>
            );
          })}
        </div>

        {roster.isLoading && tab !== "sellers" && (
          <div className="mt-8 grid place-items-center">
            <Loader2 className="size-5 animate-spin text-primary" aria-label="Loading" />
          </div>
        )}
        {roster.isError && tab !== "sellers" && (
          <p className="card-surface mt-5 p-6 text-center text-sm text-muted-foreground">
            Couldn't load the roles.{" "}
            <button className="font-semibold text-primary" onClick={() => void roster.refetch()}>
              Try again
            </button>
          </p>
        )}
        {r && tab === "admins" && <MemberList members={r.admins} empty="No Admins match." />}
        {r && tab === "moderators" && (
          <MemberList members={r.moderators} empty="No Moderators yet." removable />
        )}
        {tab === "sellers" && <SellerList q={query} />}
        {r && tab === "history" && (
          <ul className="mt-5 space-y-2">
            {r.history.length === 0 && (
              <li className="card-surface p-6 text-center text-sm text-muted-foreground">
                No ended roles yet.
              </li>
            )}
            {r.history.map((h, i) => (
              <li key={`${h.user_id}-${i}`} className="card-surface p-3 text-sm">
                <p className="font-semibold">
                  {h.name || h.email}{" "}
                  <span className="font-normal text-muted-foreground">· {h.email}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {h.role === "admin" ? "Admin" : "Moderator"} from {day(h.assigned_at)} to{" "}
                  {day(h.ended_at)} ·{" "}
                  {h.status === "resigned"
                    ? "Resigned"
                    : h.status === "replaced"
                      ? "Made an Admin"
                      : `Removed${h.ended_by_name ? ` by ${h.ended_by_name}` : ""}`}
                  {h.note && ` · “${h.note}”`}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function AddStaff() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [picked, setPicked] = useState<RoleCandidate | null>(null);
  const [role, setRole] = useState<StaffRole>("moderator");
  const [confirming, setConfirming] = useState(false);
  // Searches existing accounts only (Admins only, checked by the API): nothing is created.
  const candidates = useQuery({
    queryKey: ["admin-role-candidates", term],
    enabled: term.length >= 2,
    placeholderData: keepPreviousData,
    queryFn: () => api<RoleCandidate[]>(`/admin/roles/candidates?q=${encodeURIComponent(term)}`),
  });
  const who = picked ? picked.name || picked.email : "";
  const add = useMutation({
    mutationFn: () => apiPost("/admin/roles", { user_id: picked!.id, role }),
    onSuccess: () => {
      toast.success(
        `${who} is now ${role === "admin" ? "an Admin" : "a Moderator"}. They complete their profile the first time they open the console.`,
      );
      setPicked(null);
      setSearch("");
      setTerm("");
      setConfirming(false);
      void queryClient.invalidateQueries({ queryKey: ["admin-roles"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-role-candidates"] });
    },
    onError: (e) => {
      setConfirming(false);
      toast.error(e instanceof Error ? e.message : "Could not add the role.");
    },
  });
  function onSearch(e: FormEvent) {
    e.preventDefault();
    const t = search.trim();
    if (t.length < 2) return void toast.error("Type at least 2 letters of a name or e-mail.");
    setPicked(null);
    setTerm(t);
  }
  const results = term.length >= 2 ? (candidates.data ?? []) : [];
  return (
    <div className="card-surface mt-5 space-y-3 p-4">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <UserPlus className="size-4 text-primary" aria-hidden="true" /> Add an Admin or Moderator
      </h2>
      <form onSubmit={onSearch} className="space-y-1.5">
        <Label htmlFor="staff-search">Find their CampusCart account</Label>
        <div className="flex gap-2">
          <Input
            id="staff-search"
            type="search"
            autoComplete="off"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Name or e-mail"
          />
          <Button type="submit" variant="outline" size="sm" className="h-10">
            <Search className="size-4" aria-hidden="true" /> Search
          </Button>
        </div>
      </form>
      {term.length >= 2 && (
        <div aria-live="polite">
          {candidates.isFetching && results.length === 0 ? (
            <p className="text-xs text-muted-foreground">Searching…</p>
          ) : results.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No CampusCart account matches “{term}”. The person must register first.
            </p>
          ) : (
            <ul className="space-y-1.5" role="radiogroup" aria-label="Matching accounts">
              {results.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={picked?.id === c.id}
                    disabled={
                      !c.eligible ||
                      (!!c.staff_role && (c.staff_role === "admin" || c.staff_role === role))
                    }
                    onClick={() => setPicked(c)}
                    className={cn(
                      "w-full rounded-[10px] border px-3 py-2 text-left text-sm transition-colors disabled:opacity-60",
                      picked?.id === c.id
                        ? "border-primary bg-primary-soft"
                        : "border-input bg-surface hover:bg-muted",
                    )}
                  >
                    <span className="block font-semibold">{c.name || "(no name)"}</span>
                    <span className="block truncate text-xs text-muted-foreground">{c.email}</span>
                    <span className="mt-0.5 block text-[11px] text-muted-foreground">
                      {[
                        c.joined_at
                          ? `Joined ${new Date(c.joined_at).toLocaleDateString("en-GB")}`
                          : null,
                        c.sign_in.length
                          ? `Signs in with ${c.sign_in.map((m) => (m === "google" ? "Google" : "password")).join(" + ")}`
                          : "No sign-in method",
                        c.store_name ? `Store: ${c.store_name}` : null,
                        c.staff_role ? (c.staff_role === "admin" ? "Admin" : "Moderator") : null,
                        c.banned ? "Banned" : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium">Role</legend>
        <div className="grid max-w-xs grid-cols-2 gap-1.5" role="radiogroup" aria-label="Role">
          {(["moderator", "admin"] as const).map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={role === r}
              onClick={() => setRole(r)}
              className={cn(
                "h-10 rounded-[10px] border px-3 text-xs font-semibold transition-colors",
                role === r
                  ? "border-primary bg-primary-soft text-primary"
                  : "border-input bg-surface hover:bg-muted",
              )}
            >
              {r === "admin" ? "Admin" : "Moderator"}
            </button>
          ))}
        </div>
      </fieldset>
      <p className="text-[11px] text-muted-foreground">
        Any registered CampusCart account that can sign in and isn&apos;t banned can get a role —
        e-mail/password and Google accounts alike. The role is added to that account; no new account
        is created.
        {role === "admin" &&
          " Admins can't be removed by anyone later: they stop being Admins only by resigning."}
      </p>
      <Button
        type="button"
        size="sm"
        disabled={!picked || add.isPending}
        onClick={() => setConfirming(true)}
      >
        Add {role === "admin" ? "Admin" : "Moderator"}
      </Button>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Make this account {role === "admin" ? "an Admin" : "a Moderator"}?
            </DialogTitle>
            <DialogDescription>
              {who} ({picked?.email}) gets{" "}
              {role === "admin"
                ? "full access to the admin console, including payments, student IDs and this page. Admins can't be removed later — only they can resign."
                : "the admin console without users, payments, student IDs or role management. You can remove a Moderator at any time."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button disabled={add.isPending} onClick={() => add.mutate()}>
              {add.isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function MemberList({
  members,
  empty,
  removable = false,
}: {
  members: StaffMember[];
  empty: string;
  removable?: boolean;
}) {
  const queryClient = useQueryClient();
  const [removing, setRemoving] = useState<StaffMember | null>(null);
  const [note, setNote] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: (m: StaffMember) =>
      apiPost(`/admin/roles/${m.user_id}/remove`, {
        confirm: true,
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    onSuccess: (_d, m) => {
      toast.success(`${m.name || m.email} is no longer a Moderator.`);
      setRemoving(null);
      setNote("");
      void queryClient.invalidateQueries({ queryKey: ["admin-roles"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not remove the role."),
  });

  if (members.length === 0)
    return (
      <p className="card-surface mt-5 p-6 text-center text-sm text-muted-foreground">{empty}</p>
    );
  return (
    <>
      <ul className="mt-5 space-y-2">
        {members.map((m) => (
          <li key={m.user_id} className="card-surface p-3">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                aria-expanded={open === m.user_id}
                onClick={() => setOpen(open === m.user_id ? null : m.user_id)}
              >
                <span className="block truncate text-sm font-semibold">
                  {m.name || m.email}
                  {m.is_you && <span className="font-normal text-muted-foreground"> (you)</span>}
                </span>
                <span className="block truncate text-xs text-muted-foreground">{m.email}</span>
              </button>
              {m.status === "profile_pending" && (
                <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-semibold text-warning-foreground">
                  Profile pending
                </span>
              )}
              {removable && !m.is_you && (
                <Button
                  size="sm"
                  variant="outline"
                  className="text-destructive hover:text-destructive"
                  onClick={() => {
                    setNote("");
                    setRemoving(m);
                  }}
                >
                  <UserMinus className="size-4" aria-hidden="true" /> Remove
                </Button>
              )}
            </div>
            {open === m.user_id && (
              <dl className="mt-3 grid gap-2 rounded-xl bg-muted/60 p-3 text-xs sm:grid-cols-2">
                <Detail label="Role since" value={day(m.assigned_at)} />
                <Detail label="Added by" value={m.assigned_by_name ?? "—"} />
                <Detail label="Full name" value={m.profile?.full_name ?? "—"} />
                <Detail label="Phone" value={m.profile?.phone ?? "—"} />
                <Detail
                  label="University"
                  value={
                    m.profile
                      ? (universityBySlug(m.profile.university_slug)?.name ??
                        m.profile.university_slug)
                      : "—"
                  }
                />
                <Detail label="Department" value={m.profile?.department ?? "—"} />
                <Detail
                  label="Connection"
                  value={m.profile ? STAFF_AFFILIATION_LABELS[m.profile.affiliation] : "—"}
                />
                <Detail label="Student / employee ID" value={m.profile?.id_number ?? "—"} />
              </dl>
            )}
          </li>
        ))}
      </ul>

      <Dialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Remove {removing?.name || removing?.email} as Moderator?</DialogTitle>
            <DialogDescription>
              They lose access to the admin console straight away. Their Buyer and Seller accounts
              aren't changed.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="remove-note">Note for the history (optional)</Label>
            <Input
              id="remove-note"
              value={note}
              maxLength={200}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRemoving(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => removing && remove.mutate(removing)}
            >
              {remove.isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              Remove Moderator
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

const SELLER_STATUSES: { value: "" | StoreStatus; label: string }[] = [
  { value: "", label: "All" },
  { value: "approved", label: "Approved" },
  { value: "pending", label: "Pending" },
  { value: "rejected", label: "Rejected" },
  { value: "suspended", label: "Unpublished" },
];

function SellerList({ q }: { q: string }) {
  const [status, setStatus] = useState<"" | StoreStatus>("");
  const [page, setPage] = useState(1);
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (status) params.set("status", status);
  if (page > 1) params.set("page", String(page));
  const list = useQuery({
    queryKey: ["admin-roles-sellers", q, status, page],
    queryFn: () => api<StaffSellerList>(`/admin/roles/sellers?${params.toString()}`),
    placeholderData: keepPreviousData,
  });
  const data = list.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;
  return (
    <div className="mt-5">
      <div className="flex flex-wrap gap-2">
        {SELLER_STATUSES.map((s) => (
          <button
            key={s.value || "all"}
            type="button"
            aria-pressed={status === s.value}
            onClick={() => {
              setStatus(s.value);
              setPage(1);
            }}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-semibold",
              status === s.value
                ? "border-primary bg-primary-soft text-primary"
                : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {s.label}
          </button>
        ))}
      </div>
      {list.isLoading && (
        <div className="mt-8 grid place-items-center">
          <Loader2 className="size-5 animate-spin text-primary" aria-label="Loading" />
        </div>
      )}
      {list.isError && (
        <p className="card-surface mt-4 p-6 text-center text-sm text-muted-foreground">
          Couldn't load sellers.
        </p>
      )}
      {data && data.sellers.length === 0 && (
        <p className="card-surface mt-4 p-6 text-center text-sm text-muted-foreground">
          No sellers match.
        </p>
      )}
      <ul className="mt-4 space-y-2">
        {data?.sellers.map((s) => {
          const meta = storeStatusMeta[s.status as StoreStatus];
          return (
            <li key={s.store_id} className="card-surface p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{s.store_name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {s.seller_name} · {s.email}
                  </span>
                </span>
                {meta && (
                  <span
                    className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", meta.className)}
                  >
                    {meta.label}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {universityBySlug(s.university_slug)?.name ?? s.university_slug} · {s.category} ·{" "}
                {s.product_count} product{s.product_count === 1 ? "" : "s"} · joined{" "}
                {day(s.created_at)}
                {s.approved_at && ` · approved ${day(s.approved_at)}`}
              </p>
            </li>
          );
        })}
      </ul>
      {data && pages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm">
          <Button
            size="sm"
            variant="outline"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Previous
          </Button>
          <span className="text-muted-foreground">
            Page {page} of {pages}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={page >= pages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
