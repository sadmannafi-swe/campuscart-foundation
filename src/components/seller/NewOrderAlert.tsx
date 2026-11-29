import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Link } from "@tanstack/react-router";
import { Package, X } from "lucide-react";
import type { Order } from "@shared/types";
import { useAuth } from "@/lib/auth";
import { shortOrderId, useSellerOrders } from "@/lib/orders";
import { formatPrice } from "@/lib/format";

/** Fired when the package lands, so the Orders nav item can bounce. */
export const ORDER_LANDED = "cc:order-landed";

const seenKey = (uid: string) => `cc-seller-seen-orders:${uid}`;
const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** A short two-note chime (silently skipped if the browser blocks audio). */
function chime() {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    [880, 1318.5].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = f;
      const t = ctx.currentTime + i * 0.14;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.12, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.5);
    });
    setTimeout(() => void ctx.close(), 1200);
  } catch {
    /* no audio: the animation is enough */
  }
}

/** The visible Orders nav item (bottom bar on phones, sidebar on desktop). */
function ordersTarget(): DOMRect | null {
  const els = Array.from(document.querySelectorAll<HTMLElement>("[data-orders-target]"));
  const el = els.find((e) => e.offsetParent !== null && e.getBoundingClientRect().width > 0);
  return el ? el.getBoundingClientRect() : null;
}

/**
 * Watches the seller's orders (polled) and celebrates each NEW one: a parcel drops in,
 * pops, then flies into the Orders tab, which bounces; a banner with the order details
 * slides down with a little confetti and a chime. Orders already seen are remembered per
 * seller on this device, so existing orders never trigger it.
 */
export function NewOrderAlert() {
  const { user } = useAuth();
  const { data: orders } = useSellerOrders(user?.id);
  const [queue, setQueue] = useState<Order[]>([]);
  const shown = useRef(new Set<string>());

  useEffect(() => {
    if (!user || !orders) return;
    // Remember which orders this seller has already seen on this device (by id, so odd
    // timestamps or clock differences can't hide or replay an order).
    let seen: Set<string> | null = null;
    try {
      const raw = localStorage.getItem(seenKey(user.id));
      if (raw) seen = new Set(JSON.parse(raw) as string[]);
    } catch {
      /* private mode / bad value: treat as first visit */
    }
    const ids = orders.map((o) => o.id);
    const save = () => {
      try {
        localStorage.setItem(seenKey(user.id), JSON.stringify(ids.slice(0, 600)));
      } catch {
        /* ignore */
      }
    };
    if (!seen) return save(); // first visit: start from now, don't replay history
    const fresh = orders
      .filter((o) => !seen!.has(o.id) && !shown.current.has(o.id))
      .sort((x, y) => x.created_at.localeCompare(y.created_at))
      .slice(-3); // after a long absence, celebrate the latest few only
    if (fresh.length) {
      fresh.forEach((o) => shown.current.add(o.id));
      setQueue((q) => [...q, ...fresh]);
    }
    if (ids.some((id) => !seen!.has(id))) save();
  }, [orders, user]);

  const next = useCallback(() => setQueue((q) => q.slice(1)), []);
  const current = queue[0];

  // Tab title nudge while the page is in the background.
  useEffect(() => {
    if (!queue.length || !document.hidden) return;
    const original = document.title;
    document.title = `(${queue.length}) New order! · ${original}`;
    const back = () => {
      if (!document.hidden) document.title = original;
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      document.title = original;
    };
  }, [queue.length]);

  return current ? (
    <OrderCelebration key={current.id} order={current} more={queue.length - 1} onDone={next} />
  ) : null;
}

function OrderCelebration({
  order,
  more,
  onDone,
}: {
  order: Order;
  more: number;
  onDone: () => void;
}) {
  const parcel = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<"fly" | "banner">(reduced() ? "banner" : "fly");

  useEffect(() => {
    chime();
    if (phase !== "fly") return;
    const el = parcel.current;
    if (!el) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const start = { x: w / 2, y: -80 };
    const mid = { x: w / 2, y: h * 0.34 };
    const t = ordersTarget();
    const end = t ? { x: t.left + t.width / 2, y: t.top + t.height / 2 } : { x: w - 40, y: 40 };
    const at = (p: { x: number; y: number }, s: number, r: number) =>
      `translate(${p.x - 48}px, ${p.y - 48}px) scale(${s}) rotate(${r}deg)`;
    // arc control point: up and towards the target
    const arc = {
      x: (mid.x + end.x) / 2 + (end.x < mid.x ? -60 : 60),
      y: Math.min(mid.y, end.y) - 120,
    };
    const anim = el.animate(
      [
        { transform: at(start, 0.6, -20), opacity: 0, offset: 0 },
        {
          transform: at(mid, 1.18, 8),
          opacity: 1,
          offset: 0.28,
          easing: "cubic-bezier(.2,.9,.3,1.4)",
        },
        { transform: at(mid, 1, -4), opacity: 1, offset: 0.4 },
        { transform: at(mid, 1.05, 4), opacity: 1, offset: 0.5 },
        { transform: at(arc, 0.7, 160), opacity: 1, offset: 0.75, easing: "ease-in" },
        { transform: at(end, 0.22, 340), opacity: 0.85, offset: 1 },
      ],
      { duration: 2300, easing: "ease-in-out", fill: "forwards" },
    );
    anim.onfinish = () => {
      window.dispatchEvent(new CustomEvent(ORDER_LANDED));
      setPhase("banner");
    };
    return () => anim.cancel();
  }, [phase]);

  useEffect(() => {
    if (phase !== "banner") return;
    const t = window.setTimeout(onDone, 9000);
    return () => window.clearTimeout(t);
  }, [phase, onDone]);

  const items = order.order_items.reduce((n, i) => n + i.quantity, 0);
  return (
    <div className="pointer-events-none fixed inset-0 z-[70]" aria-live="assertive">
      {phase === "fly" && (
        <div ref={parcel} className="absolute left-0 top-0 size-24" style={{ opacity: 0 }}>
          <span
            className="order-burst absolute inset-0 rounded-full bg-accent/30"
            aria-hidden="true"
          />
          <div className="relative grid size-24 place-items-center rounded-3xl bg-gradient-to-br from-primary to-[oklch(0.38_0.09_265)] text-primary-foreground shadow-2xl ring-4 ring-surface">
            <Package className="size-11" strokeWidth={1.6} aria-hidden="true" />
            <span className="absolute -right-2 -top-2 grid size-7 place-items-center rounded-full bg-accent text-xs font-bold text-white shadow">
              +1
            </span>
          </div>
          <span className="sr-only">New order received</span>
        </div>
      )}
      {phase === "banner" && (
        <div className="absolute inset-x-0 top-3 flex justify-center px-3">
          <div
            role="status"
            className="order-banner pointer-events-auto relative w-full max-w-md overflow-hidden rounded-2xl border border-border bg-surface p-4 shadow-2xl"
            data-testid="new-order-banner"
          >
            <span
              className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-accent to-primary"
              aria-hidden="true"
            />
            {Array.from({ length: 14 }, (_, i) => (
              <i
                key={i}
                aria-hidden="true"
                className="order-confetti absolute left-10 top-8 size-1.5 rounded-[2px]"
                style={
                  {
                    "--dx": `${Math.cos((i / 14) * Math.PI * 2) * (60 + (i % 3) * 22)}px`,
                    "--dy": `${Math.sin((i / 14) * Math.PI * 2) * (40 + (i % 4) * 14)}px`,
                    background: ["var(--primary)", "var(--accent)", "var(--warning)"][i % 3],
                    animationDelay: `${(i % 5) * 25}ms`,
                  } as CSSProperties
                }
              />
            ))}
            <div className="flex items-start gap-3">
              <span className="order-pop grid size-11 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground">
                <Package className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-display text-base font-semibold">New order received! 🎉</p>
                <p className="truncate text-sm text-muted-foreground">
                  {shortOrderId(order.id)} · {order.customer_name} ·{" "}
                  {formatPrice(Number(order.subtotal))}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {items} item{items === 1 ? "" : "s"}:{" "}
                  {order.order_items.map((i) => i.product_name).join(", ")}
                  {order.payment && order.payment.method !== "cod"
                    ? ` · paid by ${order.payment.method === "bkash" ? "bKash" : "Nagad"} (verify)`
                    : " · cash on delivery"}
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <Link
                    to="/sell/dashboard/orders"
                    search={{ order: order.id }}
                    onClick={onDone}
                    className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
                  >
                    View order
                  </Link>
                  {more > 0 && (
                    <span className="text-xs font-medium text-muted-foreground">+{more} more</span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={onDone}
                aria-label="Dismiss"
                className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <span
              className="order-timer absolute bottom-0 left-0 h-0.5 bg-primary/40"
              aria-hidden="true"
            />
          </div>
        </div>
      )}
    </div>
  );
}
