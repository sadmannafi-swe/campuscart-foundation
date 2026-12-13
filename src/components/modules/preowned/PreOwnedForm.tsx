import { useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  OTHER_PREOWNED_CATEGORY,
  PREOWNED_CATEGORIES,
  PREOWNED_CONDITION_LABELS,
  PREOWNED_CONDITIONS,
  PREOWNED_PRICE_TYPE_LABELS,
  PREOWNED_PRICE_TYPES,
  type PreOwnedCondition,
  type PreOwnedPriceType,
  type PreOwnedListing,
} from "@shared/types";
import { checkCustomCategory } from "@shared/categories";
import { toProductCategory } from "@shared/catalog";
import { HierarchyPicker } from "@/components/common/HierarchyPicker";
import { hierarchyProblem } from "@/lib/hierarchy";
import { OtherCategoryField } from "@/components/common/OtherCategoryField";
import { ImagesField, accent } from "@/components/modules/ModuleKit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { apiPatch, apiPost } from "@/lib/api";
import { marketplaceName, useMarketplace } from "@/lib/marketplace";
import { useRefreshModules } from "@/lib/modules";
import { cn } from "@/lib/utils";

/** Categories a custom ("Other") name must not repeat. */
const LISTED_PREOWNED = PREOWNED_CATEGORIES.filter((c) => c !== OTHER_PREOWNED_CATEGORY);

const selectClass =
  "h-9 w-full rounded-[10px] border border-input bg-surface px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Create or edit a Pre-Owned listing. */
export function PreOwnedForm({ existing }: { existing?: PreOwnedListing }) {
  const navigate = useNavigate();
  const refresh = useRefreshModules();
  const marketplace = useMarketplace();
  const [title, setTitle] = useState(existing?.title ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [category, setCategory] = useState(existing?.category ?? "");
  const [categoryOther, setCategoryOther] = useState(existing?.category_other ?? "");
  const [hier, setHier] = useState({
    subcategory: existing?.subcategory ?? "",
    item_type: existing?.item_type ?? "",
  });
  const [priceType, setPriceType] = useState<PreOwnedPriceType>(existing?.price_type ?? "fixed");
  const categorySlug = toProductCategory(category) ?? "";
  // Listings saved as "Other" before custom names existed may stay unnamed.
  const unnamedBefore = existing?.category === OTHER_PREOWNED_CATEGORY && !existing.category_other;
  const [price, setPrice] = useState(existing ? String(existing.price) : "");
  const [original, setOriginal] = useState(
    existing?.original_price ? String(existing.original_price) : "",
  );
  const [condition, setCondition] = useState<PreOwnedCondition | "">(existing?.condition ?? "");
  const [location, setLocation] = useState(existing?.location ?? "");
  const [images, setImages] = useState<string[]>(existing?.images ?? []);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!category || !condition) return void toast.error("Choose a category and condition");
    if (category === OTHER_PREOWNED_CATEGORY && !(unnamedBefore && !categoryOther.trim())) {
      const named = checkCustomCategory(categoryOther, LISTED_PREOWNED);
      if ("error" in named) return void toast.error(named.error);
    }
    const h = hierarchyProblem(categorySlug, hier);
    if (h) return void toast.error(h);
    if (images.length === 0) return void toast.error("Add at least one photo");
    const body = {
      university_slug: existing?.university_slug ?? marketplace,
      title: title.trim(),
      description: description.trim(),
      category,
      category_other: category === OTHER_PREOWNED_CATEGORY ? categoryOther.trim() || null : null,
      subcategory: hier.subcategory || null,
      item_type: hier.item_type || null,
      price_type: priceType,
      price: Number(price),
      original_price: original ? Number(original) : null,
      condition,
      images,
      location: location.trim(),
    };
    setBusy(true);
    try {
      const id = existing
        ? (await apiPatch(`/preowned/${existing.id}`, body), existing.id)
        : (await apiPost<PreOwnedListing>("/preowned", body)).id;
      await refresh();
      toast.success(existing ? "Listing updated" : "Your item is listed");
      void navigate({ to: "/preowned/$listingId", params: { listingId: id } });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the listing");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="card-surface space-y-5 p-4 sm:p-6">
      <ImagesField kind="preowned" value={images} onChange={setImages} max={8} disabled={busy} />

      <div className="space-y-1.5">
        <Label htmlFor="po-title">Product title</Label>
        <Input
          id="po-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={120}
          placeholder="e.g. Casio FX-991ES calculator"
          required
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="po-category">Category</Label>
          <select
            id="po-category"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setHier({ subcategory: "", item_type: "" });
            }}
            className={selectClass}
            required
          >
            <option value="" disabled>
              Choose a category
            </option>
            {PREOWNED_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          {category === OTHER_PREOWNED_CATEGORY && (
            <OtherCategoryField
              className="pt-1.5"
              placeholder="e.g. Board games"
              value={categoryOther}
              onChange={setCategoryOther}
              listed={LISTED_PREOWNED}
              optional={unnamedBefore}
              hint={
                unnamedBefore
                  ? "Optional for this listing. Shown on your listing and found in search."
                  : "Shown on your listing and found in search."
              }
              onChoose={(listed) => {
                setCategory(listed);
                setCategoryOther("");
              }}
            />
          )}
        </div>
        <HierarchyPicker
          className="sm:col-span-2"
          idPrefix="po-cat"
          category={categorySlug}
          value={hier}
          onChange={setHier}
        />
        <fieldset className="space-y-1.5">
          <legend className="mb-1.5 text-sm font-medium">Condition</legend>
          <div className="grid grid-cols-4 gap-1.5">
            {PREOWNED_CONDITIONS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCondition(c)}
                aria-pressed={condition === c}
                className={cn(
                  "h-9 cursor-pointer rounded-[10px] border text-xs font-medium transition-colors",
                  condition === c
                    ? cn(accent.preowned.soft, accent.preowned.text, accent.preowned.border)
                    : "border-input bg-surface hover:bg-muted",
                )}
              >
                {PREOWNED_CONDITION_LABELS[c]}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="space-y-1.5">
          <Label htmlFor="po-price">Selling price (৳)</Label>
          <Input
            id="po-price"
            type="number"
            inputMode="numeric"
            min={0}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            required
          />
        </div>
        <fieldset className="space-y-1.5 sm:col-span-2">
          <legend className="mb-1.5 text-sm font-medium">Price type</legend>
          <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Price type">
            {PREOWNED_PRICE_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={priceType === t}
                onClick={() => setPriceType(t)}
                className={cn(
                  "h-9 cursor-pointer rounded-[10px] border text-xs font-medium transition-colors",
                  priceType === t
                    ? cn(accent.preowned.soft, accent.preowned.text, accent.preowned.border)
                    : "border-input bg-surface hover:bg-muted",
                )}
              >
                {PREOWNED_PRICE_TYPE_LABELS[t]}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {priceType === "negotiable"
              ? "Buyers can message you to discuss the price. Your listed price stays as it is."
              : "Buyers pay the listed price."}
          </p>
        </fieldset>
        <div className="space-y-1.5">
          <Label htmlFor="po-original">Original price (৳, optional)</Label>
          <Input
            id="po-original"
            type="number"
            inputMode="numeric"
            min={0}
            value={original}
            onChange={(e) => setOriginal(e.target.value)}
          />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="po-location">Location</Label>
          <Input
            id="po-location"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            maxLength={80}
            placeholder="e.g. YKSG-1, Ashulia, Knowledge Tower"
            required
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="po-description">Description</Label>
        <Textarea
          id="po-description"
          rows={5}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={2000}
          placeholder="How long you've used it, any marks or faults, what's included"
          required
        />
      </div>

      <p className="text-xs text-muted-foreground">
        Listed in {marketplaceName(existing?.university_slug ?? marketplace)} Pre-Owned. Buyers
        contact you through CampusCart Messages; your phone and e-mail stay private.
      </p>

      <Button type="submit" size="lg" disabled={busy} className={accent.preowned.button}>
        {busy && <Loader2 className="animate-spin" />}
        {existing ? "Save changes" : "Publish listing"}
      </Button>
    </form>
  );
}
