import { useEffect, useState, type ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { apiPost } from "@/lib/api";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  BadgeCheck,
  BarChart3,
  Bell,
  CreditCard,
  HelpCircle,
  LayoutGrid,
  LifeBuoy,
  LogOut,
  Menu,
  MessageCircle,
  Plus,
  Package,
  Receipt,
  Settings,
  Star,
  Store as StoreIcon,
  Truck,
  Wallet,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { AccountSwitching, SwitchAccount } from "@/components/layout/SwitchAccount";
import { useDashboardRole } from "@/lib/roles";
import { authClient } from "@/lib/authClient";
import { useSellerAccount, useSignedUrl } from "@/lib/seller";
import { useAuth } from "@/lib/auth";
import { useNotifications } from "@/lib/notifications";
import { sendPresenceAway, usePresenceAway, useUnreadChatTotal } from "@/lib/chat";
import { cn } from "@/lib/utils";
import { useImageFallback } from "@/lib/useImageFallback";
import { useTypingOnTouch } from "@/lib/useTypingOnTouch";
import { useSellerOrders } from "@/lib/orders";
import { NewOrderAlert, ORDER_LANDED } from "@/components/seller/NewOrderAlert";

const menu = [
  { label: "Dashboard", to: "/sell/dashboard" as const, icon: LayoutGrid },
  { label: "Analytics", to: "/sell/dashboard/analytics" as const, icon: BarChart3 },
  { label: "Products", to: "/sell/dashboard/products" as const, icon: Package },
  { label: "Orders", to: "/sell/dashboard/orders" as const, icon: Receipt },
  {
    label: "Payment Verification",
    to: "/sell/dashboard/payment-verification" as const,
    icon: BadgeCheck,
  },
  { label: "Delivery", to: "/sell/dashboard/delivery" as const, icon: Truck },
  { label: "Messages", to: "/sell/dashboard/messages" as const, icon: MessageCircle },
  { label: "Store setup", to: "/sell/dashboard/store" as const, icon: StoreIcon },
  { label: "Earnings", to: "/sell/dashboard/earnings" as const, icon: Wallet },
  { label: "Payments", to: "/sell/dashboard/payments" as const, icon: CreditCard },
  { label: "Reviews", to: "/sell/dashboard/reviews" as const, icon: Star },
  { label: "Notifications", to: "/sell/dashboard/notifications" as const, icon: Bell },
  { label: "Help & Support", to: "/sell/dashboard/help" as const, icon: LifeBuoy },
  { label: "Settings", to: "/sell/dashboard/settings" as const, icon: Settings },
];

/** Phone bottom bar: Home · Products · (+ Add) · Orders · Messages. More lives in the ☰ menu. */
const bottomNav = [
  { label: "Home", to: "/sell/dashboard" as const, icon: LayoutGrid },
  { label: "Products", to: "/sell/dashboard/products" as const, icon: Package },
  null,
  { label: "Orders", to: "/sell/dashboard/orders" as const, icon: Receipt },
  { label: "Messages", to: "/sell/dashboard/messages" as const, icon: MessageCircle },
];

export function StoreAvatar({
  logoPath,
  name,
  className,
}: {
  logoPath: string | null;
  name: string;
  className?: string;
}) {
  const { data: url } = useSignedUrl(logoPath);
  const img = useImageFallback(url);
  return (
    <span
      className={cn(
        "grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-primary-soft text-sm font-semibold text-primary",
        className,
      )}
    >
      {img.showImage && url ? (
        <img src={url} alt="" className="size-full object-cover" onError={img.onError} />
      ) : (
        name.slice(0, 2).toUpperCase()
      )}
    </span>
  );
}

export function SellerShell({ children, title }: { children: ReactNode; title: string }) {
  const { store } = useSellerAccount();
  // The dashboard is the Seller account type: the session takes it on entry, and this
  // tab follows if another tab switches away.
  const roleReady = useDashboardRole(store ? "seller" : null);
  const [menuOpen, setMenuOpen] = useState(false);
  const { user } = useAuth();
  const { data: notes = [] } = useNotifications(user?.id, "seller");
  const unread = notes.filter((n) => !n.read_at).length;
  const unreadMessages = useUnreadChatTotal(user?.id, "seller");
  usePresenceAway(user?.id);
  const { data: sellerOrders = [] } = useSellerOrders(user?.id);
  // Confirmed orders still to deliver (their value is the seller's pending money).
  const pendingOrders = sellerOrders.filter((o) => o.status === "confirmed").length;
  // bKash/Nagad payments the seller still has to check.
  const pendingPayments = sellerOrders.filter(
    (o) => o.payment?.status === "pending_verification",
  ).length;
  const countFor = (to: string) =>
    to === "/sell/dashboard/messages"
      ? unreadMessages
      : to === "/sell/dashboard/orders"
        ? pendingOrders
        : to === "/sell/dashboard/payment-verification"
          ? pendingPayments
          : 0;
  // The Orders tab bounces when a new-order parcel lands on it.
  const [landed, setLanded] = useState(0);
  useEffect(() => {
    const on = () => setLanded((n) => n + 1);
    window.addEventListener(ORDER_LANDED, on);
    return () => window.removeEventListener(ORDER_LANDED, on);
  }, []);
  const navigate = useNavigate();
  const typing = useTypingOnTouch();
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    sendPresenceAway();
    await authClient.signOut();
    setMenuOpen(false);
    // Back to the public home page; the guards send any stale tab to login.
    void navigate({ to: "/", replace: true });
  }

  const isActive = (to: string) =>
    to === "/sell/dashboard" ? pathname === to : pathname.startsWith(to);

  const nav = (
    <nav aria-label="Seller menu" className="space-y-1">
      {menu.map(({ label, to, icon: Icon }) => (
        <Link
          key={to}
          to={to}
          onClick={() => setMenuOpen(false)}
          {...(to === "/sell/dashboard/orders" ? { "data-orders-target": "" } : {})}
          className={cn(
            "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
            isActive(to)
              ? "bg-primary-soft text-primary"
              : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          <Icon className="size-4" aria-hidden="true" />
          {label}
          {countFor(to) > 0 && (
            <span
              key={to === "/sell/dashboard/orders" ? landed : undefined}
              className={cn(
                "ml-auto grid min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-semibold",
                to === "/sell/dashboard/orders"
                  ? "nav-bump bg-warning text-white"
                  : "bg-destructive text-destructive-foreground",
              )}
              aria-label={`${countFor(to)} unread`}
            >
              {countFor(to) > 99 ? "99+" : countFor(to)}
            </span>
          )}
        </Link>
      ))}
    </nav>
  );

  // Pinned under the scrolling menu so Logout is always the last item.
  const navFooter = (
    <div className="mt-2 shrink-0 space-y-1 border-t border-border pt-2">
      <SwitchAccount />
      <button
        type="button"
        onClick={signOut}
        className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10"
      >
        <LogOut className="size-4" aria-hidden="true" />
        Logout
      </button>
    </div>
  );

  if (!roleReady) return <AccountSwitching role="seller" />;

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-border bg-surface p-4 lg:flex">
        <div className="mb-4 flex shrink-0 items-center gap-3 rounded-xl bg-muted/60 p-3">
          <StoreAvatar logoPath={store?.logo_path ?? null} name={store?.name ?? "CC"} />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{store?.name ?? "Your store"}</p>
            <p className="text-xs text-muted-foreground">Seller</p>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{nav}</div>
        {navFooter}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-surface/95 px-4 backdrop-blur">
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger
              className="grid size-9 place-items-center rounded-lg text-foreground lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="size-5" />
            </SheetTrigger>
            <SheetContent side="left" className="flex h-full w-72 flex-col gap-0 p-4">
              <SheetTitle className="sr-only">Seller menu</SheetTitle>
              <div className="mb-4 flex shrink-0 items-center gap-3 rounded-xl bg-muted/60 p-3">
                <StoreAvatar logoPath={store?.logo_path ?? null} name={store?.name ?? "CC"} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{store?.name ?? "Your store"}</p>
                  <p className="text-xs text-muted-foreground">Seller</p>
                </div>
              </div>
              <div
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
                data-testid="seller-menu-scroll"
              >
                {nav}
              </div>
              {navFooter}
            </SheetContent>
          </Sheet>
          <h1 className="flex-1 truncate text-base font-semibold">{title}</h1>
          <Link
            to="/sell/dashboard/notifications"
            className="relative grid size-9 place-items-center rounded-lg text-muted-foreground hover:text-foreground"
            aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`}
          >
            <Bell className="size-5" />
            {unread > 0 && (
              <span className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[11px] font-semibold text-destructive-foreground">
                {unread > 9 ? "9+" : unread}
              </span>
            )}
          </Link>
        </header>

        <main className="flex-1 px-4 pb-24 pt-4 lg:pb-8">
          <div className="mx-auto w-full max-w-5xl">
            {store?.status === "pending" && (
              <div
                className="mb-4 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm"
                role="status"
                data-testid="pending-review-banner"
              >
                <span className="font-semibold">Your store is under review. </span>
                It isn&apos;t visible to buyers yet — set it up and add products now; they go live
                once CampusCart admin approves your store.
                {!pathname.startsWith("/sell/dashboard/store") && (
                  <>
                    {" "}
                    <Link
                      to="/sell/dashboard/store"
                      className="font-semibold text-primary underline"
                    >
                      Continue setup
                    </Link>
                  </>
                )}
              </div>
            )}
            {store && store.setup_prompt_seen_at === null && <SetupPrompt />}
            {store?.fee_suspension && !pathname.startsWith("/sell/dashboard/payments") && (
              <Link
                to="/sell/dashboard/payments"
                className="mb-4 block rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm"
              >
                <span className="font-semibold text-destructive">Store unpublished — </span>a
                platform fee is overdue. Tap to pay; your store is published again once the payment
                is confirmed.
              </Link>
            )}
            <div key={pathname} className="seller-page">
              {children}
            </div>
          </div>
        </main>
        <NewOrderAlert />

        <nav
          aria-label="Seller navigation"
          className={cn(
            "fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 backdrop-blur lg:hidden",
            typing && "hidden",
          )}
        >
          <ul className="grid grid-cols-5 items-end">
            {bottomNav.map((item) =>
              item === null ? (
                <li key="add" className="flex justify-center">
                  <Link
                    to="/sell/dashboard/products/new"
                    aria-label="Add product"
                    className="fab-in -mt-5 grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-primary to-[oklch(0.38_0.09_265)] text-primary-foreground shadow-[0_12px_22px_-10px_var(--primary)] ring-4 ring-surface transition-transform active:scale-90"
                  >
                    <Plus className="size-6" aria-hidden="true" />
                  </Link>
                </li>
              ) : (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    {...(item.to === "/sell/dashboard/orders" ? { "data-orders-target": "" } : {})}
                    className={cn(
                      "relative flex min-h-14 flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium transition-colors",
                      isActive(item.to) ? "text-primary" : "text-muted-foreground",
                    )}
                  >
                    <span
                      key={item.to === "/sell/dashboard/orders" ? landed : undefined}
                      className={cn(
                        "relative",
                        item.to === "/sell/dashboard/orders" && landed > 0 && "nav-bump",
                      )}
                    >
                      <item.icon className="size-5" aria-hidden="true" />
                      {countFor(item.to) > 0 && (
                        <span
                          className={cn(
                            "absolute -right-2 -top-1.5 grid min-w-4 place-items-center rounded-full px-1 text-[10px] font-semibold leading-4",
                            item.to === "/sell/dashboard/orders"
                              ? "bg-warning text-white"
                              : "bg-destructive text-destructive-foreground",
                          )}
                          aria-label={`${countFor(item.to)} ${item.to === "/sell/dashboard/orders" ? "to deliver" : "unread"}`}
                        >
                          {countFor(item.to) > 9 ? "9+" : countFor(item.to)}
                        </span>
                      )}
                    </span>
                    {item.label}
                    {isActive(item.to) && (
                      <span
                        className="nav-dot absolute bottom-1 h-1 w-5 rounded-full bg-primary"
                        aria-hidden="true"
                      />
                    )}
                  </Link>
                </li>
              ),
            )}
          </ul>
        </nav>
      </div>
    </div>
  );
}

export function SellerPlaceholder({ title, description }: { title: string; description: string }) {
  return (
    <div className="card-surface flex flex-col items-center gap-2 px-6 py-14 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-primary-soft text-primary">
        <HelpCircle className="size-6" aria-hidden="true" />
      </span>
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="max-w-sm text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

/**
 * The one-time "Set Up Your Store" prompt on the seller's first visit. Either answer is
 * saved on the store (server-side, so it never shows again on any device); setup stays
 * available from the dashboard menu.
 */
function SetupPrompt() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(true);
  async function answer(setUpNow: boolean) {
    setOpen(false);
    try {
      await apiPost("/seller/store/setup-prompt");
    } catch {
      // Shown again next time if it didn't save; nothing else depends on it.
    }
    void queryClient.invalidateQueries({ queryKey: ["seller-account"] });
    if (setUpNow) void navigate({ to: "/sell/dashboard/store" });
  }
  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && void answer(false)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Set Up Your Store</AlertDialogTitle>
          <AlertDialogDescription>
            Add your logo, contact details, delivery zones and payment numbers so buyers can order
            from you as soon as your store is approved. You can save as you go and finish later.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => void answer(false)}>Maybe Later</AlertDialogCancel>
          <AlertDialogAction onClick={() => void answer(true)}>Set Up Now</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
