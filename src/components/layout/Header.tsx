import { useCart } from "@/lib/cart";
import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import {
  Bell,
  ChevronDown,
  ChevronRight,
  Droplet,
  Home as HomeIcon,
  Menu,
  MessageCircle,
  Search,
  ShoppingCart,
  Store,
  User,
  Heart,
  Flag,
  LogOut,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/brand/Logo";
import { SearchBar } from "@/components/layout/SearchBar";
import { SwitchAccount } from "@/components/layout/SwitchAccount";
import { CategoryIcon } from "@/components/common/CategoryIcon";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { MatchToggle } from "@/components/theme/MatchToggle";
import { useTheme } from "@/lib/theme";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { categories } from "@/data/marketplace";
import { useAuth } from "@/lib/auth";
import { HEADER_CLASS, HEADER_ROW_CLASS, HEADER_SEARCH_ROW_CLASS } from "@/lib/layoutClasses";
import { useCategoryCounts } from "@/lib/liveCatalog";
import { usePresenceAway, useUnreadChatTotal } from "@/lib/chat";
import { useNotifications } from "@/lib/notifications";

const primaryLinks = [
  { label: "Stores", to: "/stores" as const },
  { label: "Offers", to: "/offers" as const },
  { label: "New Arrivals", to: "/new-arrivals" as const },
];

/** Desktop has no bottom bar, so Pre-Owned sits with the header links there. */
const desktopLinks = [...primaryLinks, { label: "Pre-Owned", to: "/preowned" as const }];

const activeProps = { className: "text-foreground after:scale-x-100" };

/** The Categories menu's rows; mounted (and counted) only while the menu is open. */
function CategoryMenuItems() {
  const counts = useCategoryCounts();
  return categories.map((category) => (
    <DropdownMenuItem key={category.id} asChild>
      <Link
        to="/products"
        search={{ category: category.slug, q: undefined, sort: undefined }}
        className="flex items-center gap-2"
      >
        <CategoryIcon name={category.icon} className="size-4 text-muted-foreground" />
        <span className="flex-1">{category.name}</span>
        <span className="text-xs text-muted-foreground">{counts[category.slug] ?? 0}</span>
      </Link>
    </DropdownMenuItem>
  ));
}

export function Header() {
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const { user, signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const { count: cartCount } = useCart();
  const unreadTotal = useUnreadChatTotal(user?.id, "personal");
  usePresenceAway(user?.id);
  const { data: buyerNotes = [] } = useNotifications(user?.id, "buyer");
  const unreadNotes = buyerNotes.filter((n) => !n.read_at).length;
  const navigate = useNavigate();
  // On the results page the header bar is the page's search box: it shows the query.
  const currentQuery =
    useSearch({ from: "/products/", shouldThrow: false, select: (s) => s.q }) ?? "";

  return (
    <header style={{ viewTransitionName: "site-header" }} className={HEADER_CLASS}>
      <div className="container-page">
        <div className={HEADER_ROW_CLASS}>
          <Logo size="sm" className="lg:h-10" />

          <div className="hidden min-w-0 lg:block">
            <SearchBar defaultValue={currentQuery} />
          </div>

          <div className="flex items-center justify-end gap-1">
            <nav aria-label="Main" className="mr-2 hidden items-center gap-1 lg:flex">
              <DropdownMenu>
                <DropdownMenuTrigger className="cursor-pointer rounded-[10px] px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground data-[state=open]:text-foreground">
                  Categories
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  <CategoryMenuItems />
                </DropdownMenuContent>
              </DropdownMenu>
              {desktopLinks.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  activeProps={activeProps}
                  className="relative rounded-[10px] px-3 py-2 text-sm font-medium text-muted-foreground transition-colors after:absolute after:inset-x-3 after:-bottom-[13px] after:h-[3px] after:origin-left after:scale-x-0 after:rounded-full after:bg-bloom after:transition-transform after:duration-300 after:ease-[var(--ease-bloom)] hover:text-foreground hover:after:scale-x-100"
                >
                  {link.label}
                </Link>
              ))}
            </nav>

            <span className="mr-1.5 hidden items-center sm:inline-flex">
              <MatchToggle size={9} />
            </span>

            <Button variant="ghost" size="icon" asChild className="relative">
              <Link to="/chat" aria-label="Messages">
                <MessageCircle />
                {unreadTotal > 0 && (
                  <span className="absolute right-1 top-1 grid min-w-[18px] h-[18px] px-1 place-items-center rounded-full bg-bloom text-[11px] font-semibold text-bloom-foreground">
                    {unreadTotal > 9 ? "9+" : unreadTotal}
                  </span>
                )}
              </Link>
            </Button>

            {user && (
              <Button variant="ghost" size="icon" asChild className="relative">
                <Link to="/notifications" aria-label="Notifications">
                  <Bell />
                  {unreadNotes > 0 && (
                    <span className="absolute right-1 top-1 grid min-w-[18px] h-[18px] px-1 place-items-center rounded-full bg-bloom text-[11px] font-semibold text-bloom-foreground">
                      {unreadNotes > 9 ? "9+" : unreadNotes}
                    </span>
                  )}
                </Link>
              </Button>
            )}

            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              aria-label="Search"
              onClick={() => setMobileSearchOpen((open) => !open)}
            >
              <Search />
            </Button>

            <Button variant="ghost" size="icon" asChild className="relative">
              <Link to="/cart" aria-label="Cart" data-cart-target="">
                <ShoppingCart />
                {cartCount > 0 && (
                  <span className="absolute right-1 top-1 grid min-w-[18px] h-[18px] px-1 place-items-center rounded-full bg-bloom text-[11px] font-semibold text-bloom-foreground">
                    {cartCount > 9 ? "9+" : cartCount}
                  </span>
                )}
              </Link>
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="hidden lg:inline-flex"
                  aria-label="Profile"
                >
                  <User />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem asChild>
                  <Link to="/sell">Sell on CampusCart</Link>
                </DropdownMenuItem>
                {user ? (
                  <>
                    <DropdownMenuItem asChild>
                      <Link to="/account">Profile</Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link to="/orders">Orders</Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={async () => {
                        await signOut();
                        void navigate({ to: "/", replace: true });
                      }}
                    >
                      Sign out
                    </DropdownMenuItem>
                  </>
                ) : (
                  <>
                    <DropdownMenuItem asChild>
                      <Link to="/account">Profile</Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link to="/auth" search={{ mode: "login" }}>
                        Log in
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link to="/auth" search={{ mode: "signup" }}>
                        Create account
                      </Link>
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Open menu">
                  <Menu />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-[86vw] max-w-sm overflow-y-auto">
                <SheetHeader>
                  <SheetTitle className="text-left">Browse CampusCart</SheetTitle>
                </SheetHeader>
                {/* Home, Pre-Owned, Orders, Messages, Cart and Profile are in the bottom
                    bar on phones and tablets, and in the header on desktop: never repeated
                    here. */}
                <nav aria-label="Menu" className="mt-2">
                  {/* First in the menu, above everything else: opening or managing a store. */}
                  <Link
                    to="/sell"
                    onClick={() => setMenuOpen(false)}
                    data-testid="menu-sell"
                    className="mt-3 flex items-center gap-3 rounded-xl border border-bloom/45 bg-bloom-soft px-3 py-3 text-sm font-semibold text-foreground shadow-[0_1px_0_oklch(0.22_0.05_265/6%)] transition-colors hover:border-bloom hover:bg-bloom-soft/80"
                    activeProps={{ className: "border-bloom" }}
                  >
                    <span className="grid size-9 place-items-center rounded-[10px] bg-bloom text-bloom-foreground">
                      <Store className="size-4" aria-hidden="true" />
                    </span>
                    <span className="flex-1">
                      Become a Seller
                      <span className="block text-xs font-normal text-muted-foreground">
                        Sell on CampusCart: open or manage your campus store
                      </span>
                    </span>
                    <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
                  </Link>
                  {/* Desktop shows these in the header itself. */}
                  <MenuSection title="Shop" className="lg:hidden">
                    <div className="cascade space-y-1">
                      {primaryLinks.map((link, i) => (
                        <Link
                          key={link.to}
                          to={link.to}
                          style={{ "--i": i } as React.CSSProperties}
                          className={MENU_LINK_CLASS}
                          activeProps={{ className: "bg-bloom-soft text-foreground" }}
                        >
                          {link.label}
                        </Link>
                      ))}
                      <MenuCategories
                        style={{ "--i": primaryLinks.length } as React.CSSProperties}
                      />
                    </div>
                  </MenuSection>

                  <MenuSection title="You">
                    {user && <SwitchAccount />}
                    <Link
                      to="/followed-stores"
                      className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors hover:bg-muted"
                      activeProps={{ className: "bg-bloom-soft" }}
                    >
                      <span className="grid size-8 place-items-center rounded-[10px] bg-primary-soft text-primary">
                        <Heart className="size-4" aria-hidden="true" />
                      </span>
                      <span className="flex-1">
                        Followed Stores
                        <span className="block text-xs font-normal text-muted-foreground">
                          Stores you follow and what you bought
                        </span>
                      </span>
                    </Link>
                    <Link
                      to="/complaints"
                      className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors hover:bg-muted"
                      activeProps={{ className: "bg-bloom-soft" }}
                    >
                      <span className="grid size-8 place-items-center rounded-[10px] bg-primary-soft text-primary">
                        <Flag className="size-4" aria-hidden="true" />
                      </span>
                      <span className="flex-1">
                        Reports & feedback
                        <span className="block text-xs font-normal text-muted-foreground">
                          Complaints, recommendations and their status
                        </span>
                      </span>
                    </Link>
                  </MenuSection>

                  <MenuSection title="Campus services">
                    <Link
                      to="/blood"
                      className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors hover:bg-blood-soft"
                      activeProps={{ className: "bg-blood-soft" }}
                    >
                      <span className="grid size-8 place-items-center rounded-[10px] bg-blood-soft text-blood">
                        <Droplet className="size-4" aria-hidden="true" />
                      </span>
                      <span className="flex-1">
                        Blood Donation
                        <span className="block text-xs font-normal text-muted-foreground">
                          Requests and donors
                        </span>
                      </span>
                    </Link>
                    <Link
                      to="/basha"
                      className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors hover:bg-basha-soft"
                      activeProps={{ className: "bg-basha-soft" }}
                    >
                      <span className="grid size-8 place-items-center rounded-[10px] bg-basha-soft text-basha">
                        <HomeIcon className="size-4" aria-hidden="true" />
                      </span>
                      <span className="flex-1">
                        BashaLagbe
                        <span className="block text-xs font-normal text-muted-foreground">
                          Rooms, roommates, apartments
                        </span>
                      </span>
                    </Link>
                  </MenuSection>
                </nav>

                {!user && (
                  <div className="mt-5 grid gap-2 px-3">
                    <Button asChild size="sm">
                      <Link to="/auth" search={{ mode: "login" }}>
                        Log in
                      </Link>
                    </Button>
                    <Button asChild size="sm" variant="outline">
                      <Link to="/auth" search={{ mode: "signup" }}>
                        Create account
                      </Link>
                    </Button>
                  </div>
                )}
                <ThemeRow />
                {user && (
                  <div className="mt-3 border-t border-border px-3 pt-3">
                    <button
                      type="button"
                      onClick={async () => {
                        setMenuOpen(false);
                        await signOut();
                        void navigate({ to: "/", replace: true });
                      }}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10"
                    >
                      <LogOut className="size-4" aria-hidden="true" />
                      Logout
                    </button>
                  </div>
                )}
              </SheetContent>
            </Sheet>
          </div>
        </div>

        <div className={HEADER_SEARCH_ROW_CLASS}>
          <SearchBar
            placeholder="Search products, stores..."
            defaultValue={currentQuery}
            autoFocus={mobileSearchOpen}
            onSubmitted={() => setMobileSearchOpen(false)}
          />
        </div>
      </div>
    </header>
  );
}

const MENU_LINK_CLASS =
  "block rounded-lg px-3 py-2.5 text-sm font-medium transition-colors hover:bg-muted";

/** A titled group of the menu. */
function MenuSection({
  title,
  className,
  children,
}: {
  title: string;
  className?: string;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <div role="group" aria-labelledby={headingId} className={cn("mt-5", className)}>
      <h3 id={headingId} className="px-3 text-xs font-semibold text-muted-foreground">
        {title}
      </h3>
      <div className="mt-2 space-y-1">{children}</div>
    </div>
  );
}

/**
 * The menu's categories: one row that slides the list open and shut (closed each time
 * the menu opens). A disclosure button, so it works by touch, mouse and keyboard, and
 * screen readers hear whether it is expanded. While closed the list is inert: no focus
 * lands on links that cannot be seen.
 */
function MenuCategories({ style }: { style?: CSSProperties }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div style={style}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          MENU_LINK_CLASS,
          "flex w-full cursor-pointer items-center justify-between text-left",
          open && "bg-muted",
        )}
      >
        Categories
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "size-4 text-muted-foreground transition-transform duration-300 ease-[var(--ease-bloom)] motion-reduce:transition-none",
            open && "rotate-180",
          )}
        />
      </button>
      {/* Height animates through the grid row (0fr to 1fr): no measuring, and only the
          menu's own content moves. */}
      <div
        id={panelId}
        inert={!open}
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-300 ease-[var(--ease-bloom)] motion-reduce:transition-none",
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <ul className="space-y-1 pl-3 pt-1">
            {categories.map((category) => (
              <li key={category.id}>
                <Link
                  to="/products"
                  search={{ category: category.slug, q: undefined, sort: undefined }}
                  className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors hover:bg-muted"
                >
                  <CategoryIcon name={category.icon} className="size-4 text-muted-foreground" />
                  {category.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

/** Phone menu: the light/dark match switch, larger and labelled. */
function ThemeRow() {
  const theme = useTheme();
  return (
    <div className="mt-6 flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium">Appearance</p>
        <p className="text-xs text-muted-foreground">
          {theme === "light"
            ? "Light — blow out the match for dark"
            : "Dark — strike the match for light"}
        </p>
      </div>
      <MatchToggle size={12} />
    </div>
  );
}
