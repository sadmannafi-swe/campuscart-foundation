import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Minus, Plus } from "lucide-react";
import { toast } from "sonner";
import { SiteLayout } from "@/components/layout/SiteLayout";
import { BackButton } from "@/components/common/BackButton";
import { ItemThumb } from "@/components/commerce/ItemThumb";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiPost } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  cart,
  lineKey,
  productToCartItem,
  resolveLine,
  useCart,
  type CartItem,
  type ResolvedLine,
} from "@/lib/cart";
import { variantLabel } from "@shared/variants";
import { TRX_ID, WALLET_NUMBER, cashoutQuote, normalizeTrxId } from "@shared/sellerPayments";
import { commonZones, PICKUP_ADDRESS } from "@shared/delivery";
import { CheckoutDeliveryTimes } from "@/components/commerce/CheckoutDeliveryTimes";
import { CheckoutDelivery } from "@/components/commerce/CheckoutDelivery";
import {
  chargeText,
  deliveryProblem,
  storeCharge,
  type CheckoutDeliveryState,
} from "@/lib/checkoutDelivery";
import {
  CheckoutPayment,
  useCheckoutPaymentOptions,
  type CheckoutMethod,
} from "@/components/commerce/CheckoutPayment";
import { useLiveProduct, useLiveProductsById } from "@/lib/liveCatalog";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";
import { marketplaceName, useMarketplace } from "@/lib/marketplace";

interface CheckoutSearch {
  buy?: string | undefined;
  qty?: number | undefined;
  /** Buy Now of a product with options: the chosen variant */
  variant?: string | undefined;
}

export const Route = createFileRoute("/checkout")({
  ssr: false,
  validateSearch: (s: Record<string, unknown>): CheckoutSearch => ({
    buy: typeof s["buy"] === "string" ? s["buy"] : undefined,
    qty: Number.isFinite(Number(s["qty"])) ? Number(s["qty"]) : undefined,
    variant: typeof s["variant"] === "string" ? s["variant"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Checkout — CampusCart" },
      {
        name: "description",
        content: "Confirm your delivery details and place your CampusCart order.",
      },
      { property: "og:title", content: "Checkout — CampusCart" },
      {
        property: "og:description",
        content: "Confirm your delivery details and place your order.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CheckoutPage,
});

function CheckoutPage() {
  const { buy, qty, variant } = Route.useSearch();
  const { user, profile, loading } = useAuth();
  const { items: cartItems } = useCart();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // Buy Now: a single product held only on this page — never added to the cart.
  const { product: buyProduct, isLoading: buyLoading } = useLiveProduct(buy ?? "", {
    enabled: Boolean(buy),
  });
  // Today's details of the cart's listings (prices, stock, availability).
  const { byId, isLoading: cartLoading } = useLiveProductsById(
    buy ? [] : cartItems.map((i) => i.productId),
  );
  const [buyQty, setBuyQty] = useState(Math.max(1, Math.min(10, qty ?? 1)));

  const buyVariant = buyProduct?.variantRows?.find((v) => v.id === variant);
  const lines: ResolvedLine[] = useMemo(() => {
    const raw: CartItem[] = buy
      ? buyProduct
        ? [
            productToCartItem(
              buyProduct,
              buyQty,
              buyVariant
                ? {
                    id: buyVariant.id,
                    label: variantLabel(buyProduct.variantOptions ?? [], buyVariant.options),
                    price: buyVariant.price ?? buyProduct.price,
                    stock: buyVariant.stock,
                  }
                : undefined,
            ),
          ]
        : []
      : cartItems;
    return raw.map((i) =>
      resolveLine(i, buyProduct?.id === i.productId ? buyProduct : byId.get(i.productId)),
    );
  }, [buy, buyProduct, buyVariant, buyQty, cartItems, byId]);
  const items = lines.map((l) => l.item);
  const lineOf = (i: CartItem) => lines.find((l) => lineKey(l.item) === lineKey(i))!;

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [delivery, setDelivery] = useState<CheckoutDeliveryState>({
    method: "delivery",
    zone: "",
    hall: "",
    address: "",
  });
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setName((v) => v || profile.full_name);
    setPhone((v) => v || profile.phone);
  }, [profile]);

  const marketplace = useMarketplace();
  // Only real listings from the current university marketplace can be ordered.
  const inMarketplace = (i: CartItem) =>
    i.live && i.universitySlug === marketplace && !lineOf(i).problem;
  const orderable = items.filter(inMarketplace);
  const demo = items.filter((i) => !inMarketplace(i));
  const subtotal = orderable.reduce((n, i) => n + i.price * i.quantity, 0);

  const pay = useCheckoutPaymentOptions(orderable, !!user);
  const orderStores = [...new Set(orderable.map((i) => i.storeId))];
  const storeOpts = orderStores.map((sid) => pay.options.find((o) => o.store_id === sid));
  // Zones every store in the order delivers to; pickup only if every store offers it.
  const zones = commonZones(storeOpts.map((o) => o?.delivery?.zones ?? []));
  const pickup = storeOpts.length > 0 && storeOpts.every((o) => o?.delivery?.pickup);
  // Pickup only when offered; when no area is deliverable but pickup is, start on pickup.
  const optionsReady = storeOpts.length > 0 && storeOpts.every((o) => !!o);
  const fulfillment: CheckoutDeliveryState =
    delivery.method === "pickup" && !pickup
      ? { ...delivery, method: "delivery" }
      : delivery.method === "delivery" && optionsReady && zones.length === 0 && pickup
        ? { ...delivery, method: "pickup" }
        : delivery;
  // Per-store delivery charge (each seller charges for their own parcel).
  const chargeOf = (sid: string) =>
    storeCharge(pay.options.find((o) => o.store_id === sid)?.delivery?.zones, fulfillment);
  const charges = orderStores.map(chargeOf);
  const deliveryTotal = charges.every((c) => c !== null)
    ? charges.reduce<number>((n, c) => n + (c ?? 0), 0)
    : null;
  const storeSubtotal = (sid: string) =>
    orderable.filter((i) => i.storeId === sid).reduce((n, i) => n + i.price * i.quantity, 0);
  const zoneCharges = (z: (typeof zones)[number]) => {
    if (z.kind === "hall") return "";
    const each = storeOpts.map((o) => o?.delivery?.zones.find((x) => x.key === z.key));
    const amounts = each.map((x) => (x ? (x.free ? 0 : x.charge) : 0));
    if (amounts.every((a) => a === 0)) return "Free";
    return orderStores.length === 1
      ? chargeText(false, amounts[0] ?? 0)
      : formatPrice(amounts.reduce((n, a) => n + a, 0));
  };
  const othersNotes = [
    ...new Set(
      storeOpts
        .map((o) => o?.delivery?.zones.find((x) => x.key === "others")?.note?.trim())
        .filter((n): n is string => !!n),
    ),
  ];
  // The place the order goes to, shown apart from its charge in the summary.
  const chosenZone = zones.find((z) => z.key === fulfillment.zone);
  const deliverTo =
    fulfillment.method === "pickup"
      ? PICKUP_ADDRESS
      : chosenZone
        ? chosenZone.kind === "hall"
          ? (chosenZone.halls?.find((h) => h.key === fulfillment.hall)?.name ?? "Choose your hall")
          : chosenZone.name
        : null;
  const [chosenMethod, setChosenMethod] = useState<CheckoutMethod>("cod");
  const [trxIds, setTrxIds] = useState<Record<string, string>>({});
  const [payerNumber, setPayerNumber] = useState("");
  const [proofIds, setProofIds] = useState<Record<string, string>>({});
  // A wallet stops being offered if the cart changes: fall back to cash on delivery.
  const method: CheckoutMethod =
    chosenMethod !== "cod" && pay.wallets.includes(chosenMethod) ? chosenMethod : "cod";
  // Wallet payments: each store is paid its own total (+ the cash-out charge for a
  // personal account's Send Money). Same calculation as the server's.
  const storePay = orderStores.map((sid) => {
    const opt = pay.options.find((o) => o.store_id === sid);
    const acc = method !== "cod" ? opt?.methods[method] : undefined;
    const base = storeSubtotal(sid) + (chargeOf(sid) ?? 0);
    return acc
      ? cashoutQuote(method as Exclude<CheckoutMethod, "cod">, acc.account_type, base)
      : null;
  });
  const cashoutTotal = storePay.reduce((n, q) => n + (q?.applies ? q.total - q.base : 0), 0);
  const total = subtotal + (deliveryTotal ?? 0) + cashoutTotal;

  const setQty = (item: CartItem, q: number) =>
    buy
      ? setBuyQty(Math.max(1, Math.min(lineOf(item).max, q)))
      : cart.setQuantity(lineKey(item), q, lineOf(item).max);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (orderable.length === 0) return;
    if (name.trim().length < 2 || phone.trim().length < 6) {
      toast.error("Please fill in your name and phone number.");
      return;
    }
    const problem = deliveryProblem(fulfillment, zones);
    if (problem) {
      toast.error(problem);
      return;
    }
    if (method !== "cod" && !WALLET_NUMBER.test(payerNumber)) {
      toast.error("Enter the 11-digit number you paid from.");
      return;
    }
    if (
      method !== "cod" &&
      orderStores.some((sid) => !TRX_ID.test(normalizeTrxId(trxIds[sid] ?? "")))
    ) {
      toast.error("Enter the TrxID (8–12 letters and numbers) for each payment.");
      return;
    }
    setBusy(true);
    try {
      // The server prices the order, splits it per store and e-mails each seller.
      const { ids: orderIds } = await apiPost<{ ids: string[] }>("/orders", {
        university: marketplace,
        items: orderable.map((i) => ({
          product_id: i.productId,
          ...(i.variantId ? { variant_id: i.variantId } : {}),
          quantity: i.quantity,
        })),
        name: name.trim(),
        phone: phone.trim(),
        fulfillment: fulfillment.method,
        ...(fulfillment.method === "delivery"
          ? {
              zone: fulfillment.zone,
              ...(fulfillment.hall ? { hall: fulfillment.hall } : {}),
              address: fulfillment.address.trim(),
            }
          : {}),
        note: note.trim(),
        payment_method: method,
        ...(method !== "cod"
          ? {
              payer_number: payerNumber,
              trx_ids: Object.fromEntries(
                orderStores.map((sid) => [sid, normalizeTrxId(trxIds[sid] ?? "")]),
              ),
              proof_ids: Object.fromEntries(
                orderStores.filter((sid) => proofIds[sid]).map((sid) => [sid, proofIds[sid]!]),
              ),
            }
          : {}),
      });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      if (!buy) cart.removeMany(orderable.map(lineKey));
      await queryClient.invalidateQueries({ queryKey: ["buyer-orders"] });
      toast.success("Order placed");
      void navigate({
        to: "/order-confirmation",
        search: { ids: orderIds.join(",") },
        replace: true,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not place the order.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SiteLayout>
      <div className="container-page py-6">
        <BackButton className="mb-3" />
        <h1 className="text-2xl font-semibold">Checkout</h1>

        {loading || buyLoading || cartLoading ? (
          <div className="mt-10 grid place-items-center">
            <Loader2 className="size-6 animate-spin text-primary" />
          </div>
        ) : !user ? (
          <div className="card-surface mt-6 p-8 text-center">
            <p className="font-semibold">Log in to place your order</p>
            <div className="mt-4 flex justify-center gap-2">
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
          </div>
        ) : items.length === 0 ? (
          <div className="card-surface mt-6 p-8 text-center">
            <p className="font-semibold">Nothing to check out</p>
            <Button asChild size="sm" className="mt-4">
              <Link to="/products" search={{}}>
                Browse products
              </Link>
            </Button>
          </div>
        ) : (
          <form
            onSubmit={onSubmit}
            className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start"
          >
            <div className="space-y-5">
              <section className="card-surface p-4">
                <h2 className="text-base font-semibold">Order items</h2>
                <ul className="mt-3 divide-y divide-border">
                  {items.map((item) => (
                    <li key={lineKey(item)} className="flex gap-3 py-3">
                      <ItemThumb path={item.imagePath} alt={item.name} className="size-14" />
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-sm font-semibold">{item.name}</p>
                        {item.variantLabel && (
                          <p className="text-xs font-medium text-foreground/80">
                            {item.variantLabel}
                          </p>
                        )}
                        <p className="text-xs text-muted-foreground">{item.storeName}</p>
                        {lineOf(item).problem ? (
                          <p className="mt-1 text-xs font-semibold text-destructive">
                            {lineOf(item).problem}
                          </p>
                        ) : !item.live ? (
                          <p className="mt-1 text-xs font-semibold text-destructive">
                            Sample listing — can't be ordered.
                          </p>
                        ) : item.universitySlug !== marketplace ? (
                          <p className="mt-1 text-xs font-semibold text-destructive">
                            Not available in the {marketplaceName(marketplace)} marketplace.
                          </p>
                        ) : null}
                        <div className="mt-2 flex items-center rounded-full border border-border w-fit">
                          <button
                            type="button"
                            aria-label="Decrease quantity"
                            onClick={() => setQty(item, item.quantity - 1)}
                            className="grid size-8 place-items-center text-muted-foreground hover:text-primary"
                          >
                            <Minus className="size-3.5" />
                          </button>
                          <span className="w-7 text-center text-sm font-semibold">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            aria-label="Increase quantity"
                            disabled={item.quantity >= lineOf(item).max}
                            onClick={() => setQty(item, item.quantity + 1)}
                            className="grid size-8 place-items-center text-muted-foreground hover:text-primary"
                          >
                            <Plus className="size-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="shrink-0 text-right text-sm">
                        <p className="font-semibold">{formatPrice(item.price * item.quantity)}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatPrice(item.price)} each
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="card-surface space-y-3 p-4">
                <h2 className="text-base font-semibold">Your details</h2>
                <div className="space-y-1.5">
                  <Label htmlFor="co-name">Full name</Label>
                  <Input
                    id="co-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={80}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="co-phone">Phone number</Label>
                  <Input
                    id="co-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    maxLength={20}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="co-note">Note for the seller (optional)</Label>
                  <Input
                    id="co-note"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={300}
                  />
                </div>
              </section>

              <CheckoutDelivery
                zones={zones}
                pickup={pickup}
                value={fulfillment}
                onChange={setDelivery}
                zoneCharges={zoneCharges}
                othersNotes={othersNotes}
              />

              <CheckoutDeliveryTimes
                stores={storeOpts.filter((o): o is NonNullable<typeof o> => !!o)}
                items={orderable}
                method={fulfillment.method}
                zone={fulfillment.method === "delivery" ? fulfillment.zone || null : null}
              />

              <CheckoutPayment
                quotes={Object.fromEntries(
                  orderStores.map((sid, i) => [sid, storePay[i] ?? null] as const),
                )}
                items={orderable}
                options={pay.options}
                wallets={pay.wallets}
                method={method}
                onMethod={setChosenMethod}
                trxIds={trxIds}
                payerNumber={payerNumber}
                onPayerNumber={setPayerNumber}
                onTrxId={(sid, trx) => setTrxIds((t) => ({ ...t, [sid]: trx }))}
                proofIds={proofIds}
                onProof={(sid, id) =>
                  setProofIds((p) => {
                    const { [sid]: _old, ...rest } = p;
                    return id ? { ...rest, [sid]: id } : rest;
                  })
                }
              />
            </div>

            <aside className="card-surface space-y-2 p-4 text-sm">
              <h2 className="text-base font-semibold">Summary</h2>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Product subtotal</span>
                <span className="font-semibold">{formatPrice(subtotal)}</span>
              </div>
              {deliverTo && (
                <div className="flex justify-between gap-3" data-testid="summary-location">
                  <span className="text-muted-foreground">
                    {fulfillment.method === "pickup" ? "Pickup point" : "Deliver to"}
                  </span>
                  <span className="text-right font-semibold">{deliverTo}</span>
                </div>
              )}
              <div className="flex justify-between" data-testid="summary-delivery">
                <span className="text-muted-foreground">
                  {fulfillment.method === "pickup" ? "Pickup" : "Delivery charge"}
                </span>
                <span
                  className={cn(
                    "font-semibold",
                    (fulfillment.method === "pickup" || deliveryTotal === 0) && "text-success",
                  )}
                >
                  {fulfillment.method === "pickup"
                    ? "Free"
                    : deliveryTotal === null
                      ? "Choose area"
                      : chargeText(false, deliveryTotal)}
                </span>
              </div>
              {cashoutTotal > 0 && (
                <div className="flex justify-between" data-testid="summary-cashout">
                  <span className="text-muted-foreground">Cash-out charge</span>
                  <span className="font-semibold">{formatPrice(cashoutTotal)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-2 text-base">
                <span className="font-semibold">Final Total</span>
                <span className="font-semibold" data-testid="summary-total">
                  {formatPrice(total)}
                </span>
              </div>
              {demo.length > 0 && orderable.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  Items that can't be ordered here stay in your cart.
                </p>
              )}
              <Button
                type="submit"
                className="mt-2 w-full"
                disabled={busy || orderable.length === 0}
              >
                {busy && <Loader2 className="mr-2 size-4 animate-spin" />}
                Place Order
              </Button>
              <p className="text-center text-[11px] text-muted-foreground">
                {method === "cod"
                  ? "Pay the seller on delivery or pickup."
                  : "Pay each seller first, then enter the TrxID above."}
              </p>
            </aside>
          </form>
        )}
      </div>
    </SiteLayout>
  );
}
