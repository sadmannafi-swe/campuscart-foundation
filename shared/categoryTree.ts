/**
 * The category hierarchy below a main category: main category → subcategory → item
 * type. One list for the Marketplace and Pre-Owned, the API and the forms. A main
 * category without subcategories (most of them) works as before.
 *
 * Slugs are derived from the names, so a name is written once. Adding a subcategory
 * or an item here is all a new one needs.
 */
import { slugify } from "./catalog";

export interface Subcategory {
  slug: string;
  name: string;
  /** Item types: what buyers search for and sellers pick. */
  items: { slug: string; name: string }[];
}

const group = (name: string, items: string[]): Subcategory => ({
  slug: slugify(name),
  name,
  items: items.map((item) => ({ slug: slugify(item), name: item })),
});

export const HOME_LIVING = "home-living";

/** Subcategories of each main category slug that has them. */
export const SUBCATEGORIES: Readonly<Record<string, readonly Subcategory[]>> = {
  [HOME_LIVING]: [
    group("Bedding & Mattress", [
      "Mattress",
      "Cotton Mattress",
      "Foam Mattress",
      "Pillow",
      "Bolster Pillow",
      "Pillow Cover",
      "Bolster Pillow Cover",
      "Bedsheet",
      "Bed Cover",
      "Comforter",
      "Quilt",
      "Blanket",
      "Duvet Cover",
      "Mattress Protector",
      "Pillow Protector",
      "Bed Runner",
    ]),
    group("Home Decoration", [
      "Wall Clock",
      "Wall Art",
      "Wall Hanging",
      "Decorative Mirror",
      "Flower Vase",
      "Artificial Flowers",
      "Showpiece",
      "Decorative Figurines",
      "Photo Frame",
      "Table Decor",
      "Candle Holder",
      "Decorative Tray",
      "Indoor Plants",
      "Artificial Plants",
      "Table Sculpture",
    ]),
    group("Curtains & Window Accessories", [
      "Window Curtains",
      "Door Curtains",
      "Blackout Curtains",
      "Sheer Curtains",
      "Curtain Rod",
      "Curtain Rings",
      "Curtain Tiebacks",
      "Blinds",
      "Mosquito Net",
    ]),
    group("Living Room & Floor", [
      "Cushion",
      "Cushion Cover",
      "Sofa Cover",
      "Sofa Cushion",
      "Chair Cover",
      "Armrest Cover",
      "Table Runner",
      "Table Cloth",
      "Dining Table Mat",
      "Throw Blanket",
      "Area Rug",
      "Carpet",
      "Door Mat",
      "Bathroom Mat",
      "Kitchen Mat",
      "Bedroom Mat",
      "Prayer Mat",
      "Floor Cushion",
      "Floor Seating Mattress",
    ]),
    group("Bathroom Essentials", [
      "Bath Towel",
      "Hand Towel",
      "Face Towel",
      "Bathrobe",
      "Bath Mat",
      "Soap Dispenser",
      "Toothbrush Holder",
      "Soap Holder",
      "Bathroom Organizer",
      "Shower Curtain",
      "Laundry Basket",
      "Tissue Holder",
    ]),
    group("Kitchen & Dining", [
      "Dinner Set",
      "Plate & Bowl",
      "Glass & Mug",
      "Serving Tray",
      "Water Bottle",
      "Food Storage Container",
      "Spice Jar",
      "Kitchen Organizer",
      "Dish Rack",
      "Kitchen Towel",
      "Apron",
      "Table Mat",
      "Lunch Box",
      "Cutlery Set",
      "Tissue Box",
    ]),
    group("Storage & Organization", [
      "Storage Basket",
      "Storage Box",
      "Clothes Organizer",
      "Wardrobe Organizer",
      "Drawer Organizer",
      "Shoe Rack",
      "Shoe Organizer",
      "Multipurpose Rack",
      "Wall Shelf",
      "Storage Bag",
      "Under-bed Storage",
    ]),
    group("Lighting", [
      "Table Lamp",
      "Bedside Lamp",
      "Night Light",
      "LED Strip Light",
      "Decorative Light",
      "Fairy Light",
      "Pendant Light",
      "Floor Lamp",
      "Wall Lamp",
      "Rechargeable Emergency Light",
    ]),
    group("Cleaning & Utility", [
      "Cleaning Brush",
      "Mop",
      "Broom",
      "Dustbin",
      "Cleaning Gloves",
      "Hanger",
      "Cloth Drying Rack",
      "Ironing Board",
      "Door Stopper",
      "Multipurpose Hooks",
      "Extension Board",
      "Shoe Cleaning Kit",
    ]),
    group("Fragrance & Aroma", [
      "Scented Candle",
      "Reed Diffuser",
      "Aroma Diffuser",
      "Room Freshener",
      "Potpourri",
      "Essential Oil",
      "Incense Holder",
      "Decorative Candle",
    ]),
  ],
};

/** The subcategories of a main category (empty when it has none). */
export const subcategoriesOf = (category: string): readonly Subcategory[] =>
  Object.prototype.hasOwnProperty.call(SUBCATEGORIES, category) ? SUBCATEGORIES[category]! : [];

export const findSubcategory = (category: string, sub: string | null | undefined) =>
  sub ? (subcategoriesOf(category).find((s) => s.slug === sub) ?? null) : null;

export const findItemType = (
  category: string,
  sub: string | null | undefined,
  item: string | null | undefined,
) => (item ? (findSubcategory(category, sub)?.items.find((i) => i.slug === item) ?? null) : null);

export type HierarchyCheck =
  { subcategory: string | null; item_type: string | null } | { error: string };

/**
 * Checks a listing's subcategory and item type against its main category. A category
 * with subcategories needs both; one without has neither (anything sent is dropped).
 */
export function checkHierarchy(
  category: string,
  sub: string | null | undefined,
  item: string | null | undefined,
): HierarchyCheck {
  const subs = subcategoriesOf(category);
  if (subs.length === 0) return { subcategory: null, item_type: null };
  const s = findSubcategory(category, sub);
  if (!s) return { error: "Pick a subcategory." };
  const i = findItemType(category, s.slug, item);
  if (!i) return { error: "Pick the type of item." };
  return { subcategory: s.slug, item_type: i.slug };
}

/** "Bedding & Mattress › Cotton Mattress", or null for a listing without them. */
export function hierarchyLabel(
  category: string,
  sub: string | null | undefined,
  item: string | null | undefined,
): string | null {
  const s = findSubcategory(category, sub);
  if (!s) return null;
  const i = findItemType(category, s.slug, item);
  return i ? `${s.name} › ${i.name}` : s.name;
}

/** Words a listing is found by in search: its subcategory and item names. */
export const hierarchyWords = (
  category: string,
  sub: string | null | undefined,
  item: string | null | undefined,
) => {
  const s = findSubcategory(category, sub);
  return s ? `${s.name} ${findItemType(category, s.slug, item)?.name ?? ""}` : "";
};

/**
 * Item types made with cotton filling, which may be priced by cotton weight (kg).
 * Weight pricing is offered only for these; every other listing keeps a fixed price.
 */
export const COTTON_WEIGHT_ITEMS: readonly string[] = [
  "mattress",
  "cotton-mattress",
  "pillow",
  "bolster-pillow",
  "comforter",
  "quilt",
  "blanket",
  "cushion",
  "sofa-cushion",
  "floor-cushion",
  "floor-seating-mattress",
];

export const allowsCottonWeight = (category: string, item: string | null | undefined) =>
  category === HOME_LIVING && !!item && COTTON_WEIGHT_ITEMS.includes(item);
