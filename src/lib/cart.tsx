import { useSyncExternalStore } from "react";
import type { Product } from "@/lib/types";
import { getStoreById } from "@/data/marketplace";

export interface CartItem {
  productId: string;
  slug: string;
  name: string;
  /** storage path for live listings (re-signed when shown) */
  imagePath?: string | undefined;
  price: number;
  quantity: number;
  sellerId?: string | undefined;
  sellerName: string;
  storeId: string;
  storeName: string;
  universitySlug: string;
  /** real seller listing that can be ordered */
  live: boolean;
  /** chosen variant (a different variant of the same product is a separate line) */
  variantId?: string | undefined;
  variantLabel?: string | undefined;
}

/** A cart line's identity: the product plus its variant. */
export const lineKey = (i: Pick<CartItem, "productId" | "variantId">) =>
  i.variantId ? `${i.productId}:${i.variantId}` : i.productId;

/** The variant chosen for a line: what the cart stores alongside the product. */
export interface ChosenVariant {
  id: string;
  label: string;
  price: number;
  /** units available; caps the quantity */
  stock: number;
}

const KEY = "campuscart-cart-v1";
const MAX_QTY = 10;
let items: CartItem[] = [];
let loaded = false;
const listeners = new Set<() => void>();
const EMPTY: CartItem[] = [];

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = window.localStorage.getItem(KEY);
    items = raw ? (JSON.parse(raw) as CartItem[]) : [];
  } catch {
    items = [];
  }
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    loaded = false;
    load();
    emit();
  });
}

function emit() {
  listeners.forEach((l) => l());
}

function save(next: CartItem[]) {
  items = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage full / blocked: keep in memory */
  }
  emit();
}

export function productToCartItem(
  product: Product,
  quantity: number,
  variant?: ChosenVariant,
): CartItem {
  const store = getStoreById(product.storeId);
  const storeName = product.storeName ?? store?.name ?? "Campus store";
  const max = variant ? Math.min(MAX_QTY, variant.stock) : MAX_QTY;
  return {
    productId: product.id,
    slug: product.slug,
    name: product.name,
    imagePath: product.imagePath,
    price: variant ? variant.price : product.price,
    quantity: Math.max(1, Math.min(max, quantity)),
    ...(variant ? { variantId: variant.id, variantLabel: variant.label } : {}),
    sellerId: product.sellerId,
    sellerName: storeName,
    storeId: product.storeId,
    storeName,
    universitySlug: product.universitySlug ?? "diu",
    live: !!product.live,
  };
}

export const cart = {
  /** Returns false when the line is already at its stock limit. */
  add(product: Product, quantity = 1, variant?: ChosenVariant): boolean {
    load();
    const k = lineKey({ productId: product.id, variantId: variant?.id });
    const max = variant ? Math.min(MAX_QTY, variant.stock) : MAX_QTY;
    const existing = items.find((i) => lineKey(i) === k);
    if (existing) {
      if (existing.quantity >= max) return false;
      save(
        items.map((i) =>
          lineKey(i) === k
            ? {
                ...i,
                quantity: Math.min(max, i.quantity + quantity),
                price: variant ? variant.price : product.price,
              }
            : i,
        ),
      );
    } else {
      save([...items, productToCartItem(product, quantity, variant)]);
    }
    return true;
  },
  /** `key` is lineKey(item). `max` caps by the line's known stock. */
  setQuantity(key: string, quantity: number, max = MAX_QTY) {
    load();
    save(
      items.map((i) =>
        lineKey(i) === key ? { ...i, quantity: Math.max(1, Math.min(MAX_QTY, max, quantity)) } : i,
      ),
    );
  },
  remove(key: string) {
    load();
    save(items.filter((i) => lineKey(i) !== key));
  },
  removeMany(keys: string[]) {
    load();
    save(items.filter((i) => !keys.includes(lineKey(i))));
  },
};

function subscribe(listener: () => void) {
  load();
  listeners.add(listener);
  // pick up storage contents loaded after first render
  queueMicrotask(listener);
  return () => listeners.delete(listener);
}

export function useCart() {
  const list = useSyncExternalStore(
    subscribe,
    () => (loaded ? items : EMPTY),
    () => EMPTY,
  );
  const count = list.reduce((n, i) => n + i.quantity, 0);
  const subtotal = list.reduce((n, i) => n + i.price * i.quantity, 0);
  return { items: list, count, subtotal };
}

/** Flat delivery charge per store order. Kept separate from product revenue. */

export interface ResolvedLine {
  item: CartItem;
  /** most units this line can have right now */
  max: number;
  /** why the line can't be ordered as is (null = fine) */
  problem: string | null;
}

/**
 * Re-checks a cart line against the current listing: today's (variant) price, the
 * variant's stock and whether it still exists. Display only: the server re-prices and
 * re-checks stock when the order is placed. Without a listing (sample items, loading)
 * the line is returned unchanged.
 */
export function resolveLine(item: CartItem, product: Product | undefined): ResolvedLine {
  if (!product) return { item, max: MAX_QTY, problem: null };
  const rows = product.variantRows ?? [];
  if (rows.length > 0) {
    if (!item.variantId)
      return { item, max: MAX_QTY, problem: "Choose an option on the product page." };
    const v = rows.find((r) => r.id === item.variantId);
    if (!v) return { item, max: MAX_QTY, problem: "This option is no longer available." };
    const max = Math.min(MAX_QTY, v.stock);
    return {
      item: {
        ...item,
        price: v.price ?? product.price,
        quantity: Math.max(1, Math.min(item.quantity, Math.max(1, max))),
      },
      max: Math.max(1, max),
      problem: v.stock <= 0 ? "Out of stock." : null,
    };
  }
  return {
    item: { ...item, price: product.price },
    max: MAX_QTY,
    problem: product.inStock ? null : "Out of stock.",
  };
}
