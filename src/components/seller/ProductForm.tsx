import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, ImagePlus, Layers, Loader2, Package, Star, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { CategoryIcon } from "@/components/common/CategoryIcon";
import { apiPatch, apiPost } from "@/lib/api";
import { thumbUrl, uploadImage } from "@/lib/uploads";
import { categories } from "@/data/marketplace";
import { liveProductSlug, refreshLiveProducts } from "@/lib/liveCatalog";
import { formatPrice } from "@/lib/format";
import { productConditions, useSellerAccount, type SellerProduct } from "@/lib/seller";
import { cn } from "@/lib/utils";
import {
  OptionsEditor,
  PriceStockEditor,
  combinations,
  comboKey,
  initialVariantState,
  variantPayload,
  type VariantState,
} from "@/components/seller/VariantEditor";
import { ACCOUNT_TYPE_LABEL, WALLETS, WALLET_LABEL } from "@shared/sellerPayments";
import { COTTON_TYPE, productTypeById } from "@shared/variants";
import { allowsCottonWeight } from "@shared/categoryTree";
import { HierarchyPicker } from "@/components/common/HierarchyPicker";
import { hierarchyProblem } from "@/lib/hierarchy";
import {
  LISTED_PRODUCT_CATEGORIES,
  OTHER_PRODUCT_CATEGORY,
  toProductCategory,
} from "@shared/catalog";
import { checkCustomCategory } from "@shared/categories";
import { OtherCategoryField } from "@/components/common/OtherCategoryField";

/** The lowest cotton-weight price, for a product priced by weight. */
function cottonFrom(v: { product_type: string; variants: { price: number | null }[] }) {
  if (v.product_type !== COTTON_TYPE) return null;
  const prices = v.variants.map((x) => x.price).filter((p): p is number => p != null);
  return prices.length ? Math.min(...prices) : null;
}

const STEPS = ["Basics", "Options", "Price & stock", "Publish"] as const;
const MAX_IMAGES = 6;
const MAX_NEW_UPLOADS = 3;
const SHORT_CATEGORY: Record<string, string> = {
  textbooks: "Books",
  electronics: "Electronics",
  stationery: "Stationery",
  fashion: "Fashion",
  food: "Food",
  hostel: "Hostel",
  sports: "Sports",
  services: "Services",
  "home-living": "Home",
  others: "Others",
};

/**
 * The category a listing opens with. Older listings may hold a category name, or one
 * that is no longer listed: that one becomes "Others" with its old name to keep or fix.
 */
function initialCategory(p?: SellerProduct): { category: string; other: string } {
  if (!p) return { category: "", other: "" };
  const slug = toProductCategory(p.category);
  if (!slug) return { category: OTHER_PRODUCT_CATEGORY, other: p.category };
  return { category: slug, other: slug === OTHER_PRODUCT_CATEGORY ? (p.category_other ?? "") : "" };
}

/**
 * Add / edit a product in four short steps: basics → options → price & stock → publish.
 * Everything is sent in one request at the end; the API validates it all again.
 */
export function ProductForm({ product }: { product?: SellerProduct }) {
  // "Add another" starts a fresh form by remounting it.
  const [round, setRound] = useState(0);
  return <Wizard key={round} product={product} onAnother={() => setRound((r) => r + 1)} />;
}

function Wizard({
  product,
  onAnother,
}: {
  product?: SellerProduct | undefined;
  onAnother: () => void;
}) {
  const { store } = useSellerAccount();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const editing = !!product;

  const [step, setStep] = useState(0);
  const [visited, setVisited] = useState(editing ? STEPS.length - 1 : 0);
  const [dir, setDir] = useState<"next" | "back">("next");
  const [shake, setShake] = useState(0);
  const [done, setDone] = useState<{ id: string; name: string } | null>(null);

  // --- form state
  const [keptImages, setKeptImages] = useState<string[]>(product?.images ?? []);
  const [files, setFiles] = useState<File[]>([]);
  const [name, setName] = useState(product?.name ?? "");
  const [category, setCategory] = useState(() => initialCategory(product).category);
  const [categoryOther, setCategoryOther] = useState(() => initialCategory(product).other);
  const [hier, setHier] = useState({
    subcategory: product?.subcategory ?? "",
    item_type: product?.item_type ?? "",
  });
  const otherInput = useRef<HTMLInputElement>(null);
  const [price, setPrice] = useState(product ? String(product.price) : "");
  const [originalPrice, setOriginalPrice] = useState(
    product?.original_price != null ? String(product.original_price) : "",
  );
  const [showDiscount, setShowDiscount] = useState(product?.original_price != null);
  const [condition, setCondition] = useState(product?.condition ?? "new");
  const [description, setDescription] = useState(product?.description ?? "");
  const [inStock, setInStock] = useState(product?.in_stock ?? true);
  const [onlinePayment, setOnlinePayment] = useState(product?.online_payment ?? false);
  const [variants, setVariants] = useState<VariantState>(() => initialVariantState(product));
  const [hasOptions, setHasOptions] = useState<boolean | null>(
    product ? (product.variant_options?.length ?? 0) > 0 : null,
  );
  const [busy, setBusy] = useState(false);

  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);
  const fileInput = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLDivElement>(null);

  const combos = combinations(variants.dims);
  const withVariants = hasOptions === true && variants.dims.length > 0;

  // ---- per-step checks (the API checks everything again)
  function problem(at: number): string | null {
    if (at === 0) {
      if (name.trim().length < 2) return "Give your product a name.";
      if (!category) return "Pick a category.";
      if (category === OTHER_PRODUCT_CATEGORY) {
        const named = checkCustomCategory(categoryOther, LISTED_PRODUCT_CATEGORIES);
        if ("error" in named) return named.error;
      }
      const h = hierarchyProblem(category, hier);
      if (h) return h;
      if (price.trim() === "" || !(Number(price) >= 0)) return "Enter a price.";
      if (originalPrice.trim() && !(Number(originalPrice) > Number(price)))
        return "The “was” price must be higher than the price.";
    }
    if (at === 1) {
      if (
        hasOptions &&
        variants.typeId === COTTON_TYPE &&
        !allowsCottonWeight(category, hier.item_type)
      )
        return "Pricing by cotton weight is for cotton-filled Home & Living items (mattresses, pillows, quilts…).";
      if (hasOptions === null) return "Choose whether it comes in different options.";
      if (hasOptions) {
        if (variants.dims.length === 0) return "Add at least one option, or choose “No, just one”.";
        const emptyDim = variants.dims.find((d) => d.values.length === 0);
        if (emptyDim) return `Pick at least one ${emptyDim.name.toLowerCase()}.`;
      }
    }
    if (at === 2 && withVariants) {
      const v = variantPayload(variants);
      if (typeof v === "string") return v;
    }
    if (at === 3 && !condition) return "Pick a condition.";
    return null;
  }

  function fail(p: string) {
    toast.error(p);
    setShake((n) => n + 1);
  }
  function goTo(to: number, d: "next" | "back") {
    setDir(d);
    setStep(to);
    setVisited((v) => Math.max(v, to));
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function go(to: number) {
    if (to > step) {
      for (let i = step; i < to; i++) {
        const p = problem(i);
        if (p) {
          if (i !== step) goTo(i, "back");
          return fail(p);
        }
      }
    }
    goTo(to, to > step ? "next" : "back");
  }

  function chooseOptions(yes: boolean) {
    if (
      !yes &&
      variants.dims.some((d) => d.values.length) &&
      !window.confirm("Remove all options?")
    )
      return;
    setHasOptions(yes);
    if (!yes) setVariants({ ...variants, dims: [], chart: null });
    else if (variants.dims.length === 0) {
      const t = productTypeById(variants.typeId);
      setVariants({
        ...variants,
        dims: t.dimensions.map((d) => ({ name: d.name, kind: d.kind, values: [] })),
      });
    }
  }

  async function submit() {
    if (!store) return;
    for (let i = 0; i < STEPS.length; i++) {
      const p = problem(i);
      if (p) {
        goTo(i, "back");
        return fail(p);
      }
    }
    const v = variantPayload(withVariants ? variants : { ...variants, dims: [], chart: null });
    if (typeof v === "string") return fail(v);
    setBusy(true);
    try {
      const uploaded: string[] = [];
      for (const file of files) {
        try {
          uploaded.push(await uploadImage(file, "product"));
        } catch (err) {
          toast.error(`${file.name}: ${err instanceof Error ? err.message : "upload failed"}`);
        }
      }
      const payload = {
        name: name.trim(),
        category,
        category_other: category === OTHER_PRODUCT_CATEGORY ? categoryOther.trim() : null,
        subcategory: hier.subcategory || null,
        item_type: hier.item_type || null,
        // Priced by cotton weight: the listing shows "from" the lightest weight's price.
        price: cottonFrom(v) ?? Number(price),
        original_price: originalPrice.trim() ? Number(originalPrice) : null,
        condition,
        description: description.trim(),
        images: keptImages.concat(uploaded).slice(0, MAX_IMAGES),
        // With variants the server derives availability from their stock.
        in_stock: inStock,
        online_payment: onlinePayment,
        ...v,
      };
      if (product) {
        await apiPatch(`/seller/products/${product.id}`, payload);
        await queryClient.invalidateQueries({ queryKey: ["seller-products", store.id] });
        // Show the edit in this browser's catalogue views right away, past the CDN copy.
        await refreshLiveProducts(queryClient);
        toast.success("Product updated");
        void navigate({ to: "/sell/dashboard/products" });
      } else {
        const created = await apiPost<SellerProduct>("/seller/products", payload);
        await queryClient.invalidateQueries({ queryKey: ["seller-products", store.id] });
        // Load the marketplace past the CDN cache so "View product" finds it right away.
        await refreshLiveProducts(queryClient);
        setDone({ id: created.id, name: created.name });
        top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    } catch (error) {
      fail(error instanceof Error ? error.message : "Could not save the product.");
    } finally {
      setBusy(false);
    }
  }

  // ---- derived preview numbers
  const base = Number(price) || 0;
  const rowPrices = withVariants
    ? combos.map((vals) => {
        const r = variants.rows[comboKey(vals)];
        return variants.pricing === "per_variant" && r?.price.trim() ? Number(r.price) : base;
      })
    : [base];
  const minPrice = rowPrices.length ? Math.min(...rowPrices) : base;
  const fromPrefix = withVariants && rowPrices.some((p) => p !== minPrice) ? "From " : "";
  const totalStock = combos.reduce(
    (n, vals) => n + (Number(variants.rows[comboKey(vals)]?.stock) || 0),
    0,
  );
  const available = withVariants ? totalStock > 0 : inStock;
  const firstKept = keptImages[0];
  const cover = firstKept ? (thumbUrl(firstKept, 200) ?? firstKept) : (previews[0] ?? null);

  if (done)
    return (
      <DoneScreen
        name={done.name}
        cover={cover}
        priceText={`${fromPrefix}${formatPrice(minPrice)}`}
        slug={liveProductSlug(done.name, done.id)}
        onAnother={onAnother}
      />
    );

  const imageCount = keptImages.length + files.length;
  const categoryIcon = categories.find((c) => c.slug === category)?.icon ?? "Tag";

  const form = (
    <div ref={top} className="scroll-mt-20 pb-28 lg:pb-0">
      {/* progress */}
      <nav aria-label="Steps" className="mb-5">
        <ol className="grid grid-cols-4 gap-1.5">
          {STEPS.map((label, i) => (
            <li key={label}>
              <button
                type="button"
                disabled={i > visited}
                onClick={() => go(i)}
                aria-current={i === step ? "step" : undefined}
                className="group block w-full text-left disabled:cursor-default"
              >
                <span className="block h-1.5 overflow-hidden rounded-full bg-border">
                  <span
                    className="block h-full rounded-full bg-primary transition-[width] duration-500 ease-[cubic-bezier(.2,.8,.2,1)]"
                    style={{ width: i <= step ? "100%" : "0%" }}
                  />
                </span>
                <span
                  className={cn(
                    "mt-1.5 flex items-center gap-1 text-[11px] font-medium transition-colors",
                    i === step ? "text-foreground" : "text-muted-foreground",
                    i < step && "group-hover:text-primary",
                  )}
                >
                  {i < step ? (
                    <Check className="size-3 text-accent" aria-hidden="true" />
                  ) : (
                    <span className="tabular-nums">{i + 1}</span>
                  )}
                  <span className="truncate">{label}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <div
        key={`${step}-${shake}`}
        className={cn(dir === "next" ? "wiz-next" : "wiz-back", shake > 0 && "wiz-shake")}
      >
        {step === 0 && (
          <div className="space-y-5">
            <StepTitle title="The basics" hint="Photo, name, category and price." />
            <div>
              <Label className="mb-2 block">
                Photos{" "}
                <span className="font-normal text-muted-foreground">· up to {MAX_IMAGES}</span>
              </Label>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {keptImages.map((url, i) => (
                  <PhotoTile
                    key={url}
                    src={thumbUrl(url, 300) ?? url}
                    cover={i === 0}
                    onRemove={() => setKeptImages((k) => k.filter((x) => x !== url))}
                  />
                ))}
                {previews.map((src, i) => (
                  <PhotoTile
                    key={src}
                    src={src}
                    cover={keptImages.length === 0 && i === 0}
                    onRemove={() => setFiles((f) => f.filter((_, j) => j !== i))}
                  />
                ))}
                {imageCount < MAX_IMAGES && files.length < MAX_NEW_UPLOADS && (
                  <button
                    type="button"
                    onClick={() => fileInput.current?.click()}
                    className="grid aspect-square place-items-center rounded-2xl border-2 border-dashed border-primary/35 bg-primary-soft/50 text-primary transition-[transform,background-color] hover:bg-primary-soft active:scale-95"
                  >
                    <span className="flex flex-col items-center gap-1 text-xs font-semibold">
                      <ImagePlus className="size-6" aria-hidden="true" />
                      Add photo
                    </span>
                  </button>
                )}
              </div>
              <input
                ref={fileInput}
                id="p-images"
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                onChange={(e) => {
                  const room = Math.min(MAX_NEW_UPLOADS - files.length, MAX_IMAGES - imageCount);
                  const picked = Array.from(e.target.files ?? []).slice(0, Math.max(0, room));
                  setFiles((f) => [...f, ...picked]);
                  e.target.value = "";
                }}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="p-name">What are you selling?</Label>
              <Input
                id="p-name"
                autoComplete="off"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Handpainted Campus T-shirt"
                maxLength={80}
                className="h-12 text-base"
              />
            </div>

            <div>
              <Label className="mb-2 block">Category</Label>
              <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Category">
                {categories.map((c) => (
                  <button
                    key={c.slug}
                    type="button"
                    role="radio"
                    aria-checked={category === c.slug}
                    aria-label={c.name}
                    onClick={() => {
                      if (c.slug !== category) setHier({ subcategory: "", item_type: "" });
                      setCategory(c.slug);
                      if (c.slug === OTHER_PRODUCT_CATEGORY)
                        requestAnimationFrame(() => otherInput.current?.focus());
                    }}
                    className={cn(
                      "flex flex-col items-center gap-1.5 rounded-2xl border-[1.5px] px-1 py-3 text-center text-[11px] font-semibold leading-tight transition-[border-color,background-color,transform] active:scale-95",
                      category === c.slug
                        ? "chip-pop border-primary bg-primary-soft text-primary"
                        : "border-border bg-surface hover:border-primary/40",
                    )}
                  >
                    <CategoryIcon name={c.icon} className="size-5" />
                    {SHORT_CATEGORY[c.slug] ?? c.name}
                  </button>
                ))}
              </div>
              <HierarchyPicker
                className="wiz-rise mt-3"
                idPrefix="p-cat"
                category={category}
                value={hier}
                onChange={setHier}
              />
              {category === OTHER_PRODUCT_CATEGORY && (
                <OtherCategoryField
                  className="mt-3"
                  inputRef={otherInput}
                  value={categoryOther}
                  onChange={setCategoryOther}
                  listed={LISTED_PRODUCT_CATEGORIES}
                  hint="Shown on your listing. Buyers find it under Others and in search."
                  onChoose={(listed) => {
                    setCategory(toProductCategory(listed) ?? "");
                    setCategoryOther("");
                  }}
                />
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="p-price">Price</Label>
              <MoneyInput id="p-price" value={price} onChange={setPrice} placeholder="0" />
              {!showDiscount ? (
                <button
                  type="button"
                  onClick={() => setShowDiscount(true)}
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  + Add a discount{" "}
                  <span className="font-normal text-muted-foreground">(shows a “was” price)</span>
                </button>
              ) : (
                <div className="wiz-rise space-y-1.5 pt-2">
                  <Label htmlFor="p-original-price">Was (before discount)</Label>
                  <MoneyInput
                    id="p-original-price"
                    value={originalPrice}
                    onChange={setOriginalPrice}
                    placeholder="Higher than the price"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Shows this listing in Offers with the saving.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-5">
            <StepTitle
              title="Options"
              hint="Does it come in different sizes, colours or volumes?"
            />
            <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Has options">
              <ChoiceCard
                on={hasOptions === false}
                onClick={() => chooseOptions(false)}
                icon={<Package className="size-6" aria-hidden="true" />}
                title="No, just one"
                hint="A single item"
              />
              <ChoiceCard
                on={hasOptions === true}
                onClick={() => chooseOptions(true)}
                icon={<Layers className="size-6" aria-hidden="true" />}
                title="Yes"
                hint="Sizes, colours…"
              />
            </div>
            {hasOptions && (
              <div className="wiz-rise">
                <OptionsEditor
                  value={variants}
                  onChange={setVariants}
                  allowCotton={allowsCottonWeight(category, hier.item_type)}
                />
              </div>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <StepTitle
              title="Price & stock"
              hint={withVariants ? "Set the stock of each variant." : "Is it available right now?"}
            />
            {withVariants ? (
              <PriceStockEditor value={variants} onChange={setVariants} basePrice={price} />
            ) : (
              <ToggleCard
                id="p-in-stock"
                title="In stock"
                hint={inStock ? "Buyers can order it now." : "Shown as out of stock."}
                checked={inStock}
                onChange={setInStock}
              />
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <StepTitle title="Almost done" hint="Condition, a short description and payment." />
            <div>
              <Label className="mb-2 block">Condition</Label>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Condition">
                {productConditions.map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={condition === c}
                    onClick={() => setCondition(c)}
                    className={cn(
                      "h-10 rounded-xl border-[1.5px] px-4 text-sm font-semibold transition-colors active:scale-95",
                      condition === c
                        ? "chip-pop border-primary bg-primary text-primary-foreground"
                        : "border-border bg-surface hover:border-primary/40",
                    )}
                  >
                    {c === "new" ? "New" : c === "like-new" ? "Like new" : "Used"}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="p-desc">
                Description <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Textarea
                id="p-desc"
                autoComplete="off"
                value={description}
                onChange={(e) => setDescription(e.target.value.slice(0, 500))}
                placeholder="Material, how to use, what's included…"
                rows={3}
              />
              <p className="text-right text-[11px] text-muted-foreground">
                {description.length}/500
              </p>
            </div>

            <div className="rounded-2xl border border-border bg-surface p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Label htmlFor="p-online-pay" className="text-sm font-semibold">
                    Enable Online Payment
                  </Label>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Buyers can pay with your bKash / Nagad. Cash on delivery is always on.
                  </p>
                </div>
                <Switch
                  id="p-online-pay"
                  checked={onlinePayment}
                  onCheckedChange={setOnlinePayment}
                />
              </div>
              {onlinePayment && (
                <div className="wiz-rise mt-3 flex flex-wrap gap-2">
                  {WALLETS.map((w) => {
                    const acc = store?.payment_methods?.[w];
                    return acc ? (
                      <span
                        key={w}
                        className="rounded-full bg-accent/15 px-2.5 py-1 text-[11px] font-bold text-accent"
                      >
                        ✓ {WALLET_LABEL[w]} · {ACCOUNT_TYPE_LABEL[acc.account_type]}
                      </span>
                    ) : null;
                  })}
                  {!WALLETS.some((w) => store?.payment_methods?.[w]) && (
                    <p className="text-[11px] text-warning">
                      No bKash/Nagad account yet —{" "}
                      <Link to="/sell/dashboard/settings" className="font-semibold underline">
                        add one in Settings
                      </Link>{" "}
                      so buyers can use it.
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-border bg-surface p-4" aria-label="Preview">
              <p className="mb-2 text-[11px] font-bold tracking-wide text-muted-foreground">
                PREVIEW
              </p>
              <div className="flex items-center gap-3">
                <Thumb cover={cover} icon={categoryIcon} />
                <div className="min-w-0">
                  <p className="truncate font-semibold">{name || "Your product"}</p>
                  <p className="text-xs text-muted-foreground">
                    {fromPrefix}
                    <b className="text-foreground">{formatPrice(minPrice)}</b>
                    {withVariants && ` · ${combos.length} variants · ${totalStock} in stock`}
                  </p>
                  <p
                    className={cn(
                      "mt-0.5 text-xs font-semibold",
                      available ? "text-accent" : "text-destructive",
                    )}
                  >
                    ● {available ? "In stock" : "Out of stock"}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {form}

      {/* actions: pinned above the seller bottom bar on phones. Kept beside the form, not
          in it: the seller page's rise-in animation leaves a transform on the form, and a
          transformed ancestor, not the screen, would then be what the bar is fixed to. */}
      <div className="fixed inset-x-0 bottom-[calc(3.5rem+1px)] z-30 border-t border-border bg-background/95 px-4 py-3 backdrop-blur lg:static lg:my-6 lg:border-0 lg:bg-transparent lg:p-0">
        <div className="mx-auto flex max-w-xl gap-2 lg:max-w-none">
          {step > 0 && (
            <Button
              type="button"
              variant="outline"
              className="h-12 px-5"
              onClick={() => go(step - 1)}
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back
            </Button>
          )}
          {step < STEPS.length - 1 ? (
            <Button type="button" className="h-12 flex-1 text-base" onClick={() => go(step + 1)}>
              Next
              {step === 1 && withVariants && combos.length > 0 && (
                <span className="font-normal opacity-80">· {combos.length} variants</span>
              )}
            </Button>
          ) : (
            <Button
              type="button"
              className="h-12 flex-1 text-base"
              disabled={busy || !store}
              onClick={() => void submit()}
            >
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {editing ? "Save Changes" : busy ? "Publishing…" : "Publish"}
            </Button>
          )}
        </div>
      </div>
    </>
  );
}

/* ---------------------------------------------------------------------------------- */

function StepTitle({ title, hint }: { title: string; hint: string }) {
  return (
    <div>
      <h3 className="font-display text-xl font-semibold">{title}</h3>
      <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>
    </div>
  );
}

function Thumb({
  cover,
  icon,
  size = "size-16",
}: {
  cover: string | null;
  icon: string;
  size?: string;
}) {
  return (
    <div
      className={cn(
        "grid shrink-0 place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-primary-soft to-accent-soft",
        size,
      )}
    >
      {cover ? (
        <img src={cover} alt="" className="size-full object-cover" />
      ) : (
        <CategoryIcon name={icon} className="size-7 text-primary/70" />
      )}
    </div>
  );
}

function MoneyInput({
  id,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-semibold text-muted-foreground">
        ৳
      </span>
      <Input
        id={id}
        autoComplete="off"
        type="number"
        min={0}
        step="1"
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-12 pl-8 text-base"
      />
    </div>
  );
}

function PhotoTile({
  src,
  cover,
  onRemove,
}: {
  src: string;
  cover: boolean;
  onRemove: () => void;
}) {
  return (
    <div className="wiz-pop relative aspect-square overflow-hidden rounded-2xl border border-border bg-muted">
      <img src={src} alt="" className="size-full object-cover" />
      {cover && (
        <span className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-foreground">
          <Star className="size-2.5" aria-hidden="true" /> Cover
        </span>
      )}
      <button
        type="button"
        aria-label="Remove photo"
        onClick={onRemove}
        className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-background/90 text-foreground shadow-sm transition-transform hover:scale-110"
      >
        <X className="size-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

function ChoiceCard({
  on,
  onClick,
  icon,
  title,
  hint,
}: {
  on: boolean;
  onClick: () => void;
  icon: ReactNode;
  title: string;
  hint: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={cn(
        "relative rounded-2xl border-[1.5px] p-4 text-left transition-[border-color,background-color,transform] duration-200 active:scale-[0.97]",
        on ? "border-primary bg-primary-soft" : "border-border bg-surface hover:border-primary/40",
      )}
    >
      <span className={cn("inline-block text-primary", on && "chip-pop")}>{icon}</span>
      <span className="mt-2 block text-sm font-semibold">{title}</span>
      <span className="block text-[11px] text-muted-foreground">{hint}</span>
      {on && (
        <span className="wiz-check absolute right-3 top-3 grid size-6 place-items-center rounded-full bg-primary text-primary-foreground">
          <Check className="size-3.5" aria-hidden="true" />
        </span>
      )}
    </button>
  );
}

function ToggleCard({
  id,
  title,
  hint,
  checked,
  onChange,
}: {
  id: string;
  title: string;
  hint: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4">
      <div>
        <Label htmlFor={id} className="text-sm font-semibold">
          {title}
        </Label>
        <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

/** The celebration after publishing, with what to do next. */
function DoneScreen({
  name,
  cover,
  priceText,
  slug,
  onAnother,
}: {
  name: string;
  cover: string | null;
  priceText: string;
  slug: string;
  onAnother: () => void;
}) {
  return (
    <div className="flex flex-col items-center px-2 py-8 text-center" role="status">
      <div className="relative grid size-28 place-items-center">
        <span className="wiz-ring absolute inset-0 rounded-full bg-accent/25" aria-hidden="true" />
        <span
          className="wiz-ring absolute inset-0 rounded-full bg-accent/15 [animation-delay:200ms]"
          aria-hidden="true"
        />
        {Array.from({ length: 12 }, (_, i) => (
          <i
            key={i}
            aria-hidden="true"
            className="wiz-confetti absolute left-1/2 top-1/2 size-2 rounded-[2px]"
            style={
              {
                "--a": `${i * 30}deg`,
                background: ["var(--primary)", "var(--accent)", "var(--warning)"][i % 3],
                animationDelay: `${120 + (i % 4) * 30}ms`,
              } as CSSProperties
            }
          />
        ))}
        <span className="wiz-check relative grid size-24 place-items-center rounded-full bg-accent text-white shadow-lg">
          <svg
            viewBox="0 0 24 24"
            className="size-12"
            fill="none"
            stroke="currentColor"
            strokeWidth={2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M5 12.5l4.2 4.2L19 7" pathLength={1} className="wiz-draw" />
          </svg>
        </span>
      </div>
      <h3 className="wiz-rise mt-6 font-display text-2xl font-semibold [animation-delay:250ms]">
        Your product is live!
      </h3>
      <p className="wiz-rise mt-1 text-sm text-muted-foreground [animation-delay:320ms]">
        Students can find it in your store and on the marketplace.
      </p>
      <div className="wiz-rise mt-5 flex w-full max-w-sm items-center gap-3 rounded-2xl border border-border bg-surface p-3 text-left [animation-delay:400ms]">
        <Thumb cover={cover} icon="Package" size="size-14" />
        <div className="min-w-0">
          <p className="truncate font-semibold">{name}</p>
          <p className="text-xs text-muted-foreground">{priceText}</p>
        </div>
      </div>
      <div className="wiz-rise mt-6 grid w-full max-w-sm gap-2 [animation-delay:480ms]">
        <Button asChild className="h-12 text-base">
          <Link to="/products/$productSlug" params={{ productSlug: slug }}>
            View product
          </Link>
        </Button>
        <Button type="button" variant="outline" className="h-12" onClick={onAnother}>
          + Add another
        </Button>
        <Button asChild variant="ghost" className="h-10 text-sm">
          <Link to="/sell/dashboard/products">Back to my products</Link>
        </Button>
      </div>
    </div>
  );
}
