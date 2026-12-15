import { useState, type ReactNode } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  BadgeCheck,
  BarChart3,
  Contact,
  CreditCard,
  Flag,
  LayoutGrid,
  LogOut,
  Menu,
  Package,
  Search,
  ShieldCheck,
  Users,
} from "lucide-react";
import { ACCOUNT_ROLE_LABELS, type StaffRole } from "@shared/roles";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { SwitchAccount } from "@/components/layout/SwitchAccount";
import { useAuth } from "@/lib/auth";
import { useStaffRole } from "@/lib/roles";
import { cn } from "@/lib/utils";

interface NavItem {
  label: string;
  to: string;
  icon: typeof LayoutGrid;
  /** Admins only: hidden for Moderators (the pages and APIs refuse them too). */
  adminOnly?: boolean;
}

/** The console's navigation, grouped. */
export const ADMIN_NAV: { title: string; items: NavItem[] }[] = [
  {
    title: "Overview",
    items: [
      { label: "Dashboard", to: "/ccadmingo", icon: LayoutGrid },
      { label: "Analytics", to: "/ccadmingo/analytics", icon: BarChart3 },
    ],
  },
  {
    title: "Marketplace",
    items: [
      { label: "Products", to: "/ccadmingo/products", icon: Package },
      { label: "Complaints", to: "/ccadmingo/complaints", icon: Flag },
      { label: "Contact & Social", to: "/ccadmingo/contact-settings", icon: Contact },
      {
        label: "Popular Searches",
        to: "/ccadmingo/popular-searches",
        icon: Search,
        adminOnly: true,
      },
    ],
  },
  {
    title: "People",
    items: [
      { label: "Users", to: "/ccadmingo/users", icon: Users, adminOnly: true },
      {
        label: "Administrative Roles",
        to: "/ccadmingo/roles",
        icon: ShieldCheck,
        adminOnly: true,
      },
    ],
  },
  {
    title: "Finance",
    items: [
      { label: "Payments", to: "/ccadmingo/payments", icon: CreditCard, adminOnly: true },
      {
        label: "Order Payments",
        to: "/ccadmingo/order-payments",
        icon: BadgeCheck,
        adminOnly: true,
      },
    ],
  },
];

export const adminNavFor = (role: StaffRole) =>
  ADMIN_NAV.map((g) => ({
    ...g,
    items: g.items.filter((i) => role === "admin" || !i.adminOnly),
  })).filter((g) => g.items.length > 0);

/**
 * The admin console frame: a grouped sidebar on wide screens, a ☰ menu on phones, with
 * Switch Account and Logout at the bottom. Wraps every console page (inside AdminGate).
 */
export function AdminShell({ children }: { children: ReactNode }) {
  const role = useStaffRole();
  const [open, setOpen] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const groups = adminNavFor(role);
  const isActive = (to: string) =>
    to === "/ccadmingo" ? pathname === to || pathname === "/ccadmingo/" : pathname.startsWith(to);

  async function logout() {
    setOpen(false);
    await queryClient.cancelQueries();
    await signOut();
    void navigate({ to: "/", replace: true });
  }

  const nav = (
    <nav aria-label="Admin console" className="space-y-4">
      {groups.map((g) => (
        <div key={g.title}>
          <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {g.title}
          </p>
          <ul className="space-y-0.5">
            {g.items.map(({ label, to, icon: Icon }) => (
              <li key={to}>
                <Link
                  to={to}
                  onClick={() => setOpen(false)}
                  aria-current={isActive(to) ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                    isActive(to)
                      ? "bg-primary-soft text-primary"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <Icon className="size-4" aria-hidden="true" />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );

  // Pinned under the scrolling menu: Logout is always the last item.
  const footer = (
    <div className="mt-2 shrink-0 space-y-1 border-t border-border pt-2">
      <SwitchAccount />
      <button
        type="button"
        onClick={() => void logout()}
        className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10"
      >
        <LogOut className="size-4" aria-hidden="true" />
        Logout
      </button>
    </div>
  );

  const brand = (
    <div className="mb-4 flex shrink-0 items-center gap-3 rounded-xl bg-muted/60 p-3">
      <span className="grid size-9 place-items-center rounded-xl bg-primary-soft text-primary">
        <ShieldCheck className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">CampusCart Console</p>
        <p className="text-xs text-muted-foreground">{ACCOUNT_ROLE_LABELS[role]}</p>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-border bg-surface p-4 lg:flex">
        {brand}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{nav}</div>
        {footer}
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-surface/95 px-4 backdrop-blur lg:hidden">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger
              className="grid size-9 place-items-center rounded-lg text-foreground"
              aria-label="Open admin menu"
            >
              <Menu className="size-5" />
            </SheetTrigger>
            <SheetContent side="left" className="flex h-full w-72 flex-col gap-0 p-4">
              <SheetTitle className="sr-only">Admin menu</SheetTitle>
              {brand}
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{nav}</div>
              {footer}
            </SheetContent>
          </Sheet>
          <p className="flex-1 truncate text-base font-semibold">CampusCart Console</p>
        </header>
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}
