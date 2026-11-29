import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiPatch, apiPost } from "@/lib/api";
import { uploadImage } from "@/lib/uploads";
import { categories } from "@/data/marketplace";
import { productConditions, useSellerAccount, type SellerProduct } from "@/lib/seller";
import {
  VariantEditor,
  initialVariantState,
  variantPayload,
  type VariantState,
} from "@/components/seller/VariantEditor";

export function ProductForm({ product }: { product?: SellerProduct }) {
  const { store } = useSellerAccount();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [files, setFiles] = useState<File[]>([]);
  const [name, setName] = useState(product?.name ?? "");
  const [category, setCategory] = useState(product?.category ?? "");
  const [price, setPrice] = useState(product ? String(product.price) : "");
  const [originalPrice, setOriginalPrice] = useState(
    product?.original_price != null ? String(product.original_price) : "",
  );
  const [condition, setCondition] = useState(product?.condition ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [inStock, setInStock] = useState(product?.in_stock ?? true);
  const [variants, setVariants] = useState<VariantState>(() => initialVariantState(product));
  const [onlinePayment, setOnlinePayment] = useState(product?.online_payment ?? false);
  const [busy, setBusy] = useState(false);
  const hasVariants = variants.dims.length > 0;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!store) return;
    if (originalPrice.trim() && !(Number(originalPrice) > Number(price))) {
      toast.error("Original price must be greater than the selling price.");
      return;
    }
    const v = variantPayload(variants);
    if (typeof v === "string") {
      toast.error(v);
      return;
    }
    setBusy(true);
    try {
      const uploaded: string[] = [];
      for (const file of files.slice(0, 3)) {
        try {
          uploaded.push(await uploadImage(file, "product"));
        } catch (err) {
          toast.error(`${file.name}: ${err instanceof Error ? err.message : "upload failed"}`);
        }
      }
      const images = (product?.images ?? []).concat(uploaded).slice(0, 6);

      const payload = {
        name: name.trim(),
        category,
        price: Number(price),
        original_price: originalPrice.trim() ? Number(originalPrice) : null,
        condition,
        description: description.trim(),
        images,
        // With variants the server derives availability from their stock.
        in_stock: inStock,
        online_payment: onlinePayment,
        ...v,
      };

      if (product) await apiPatch(`/seller/products/${product.id}`, payload);
      else await apiPost("/seller/products", payload);

      await queryClient.invalidateQueries({ queryKey: ["seller-products", store.id] });
      toast.success(product ? "Product updated" : "Product published");
      void navigate({ to: "/sell/dashboard/products" });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the product.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="card-surface space-y-4 p-4">
      <div className="space-y-1.5">
        <Label htmlFor="p-name">Product Name</Label>
        <Input
          id="p-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Enter product name"
          maxLength={80}
          required
        />
      </div>

      <div className="space-y-1.5">
        <Label>Category</Label>
        <Select value={category} onValueChange={setCategory} required>
          <SelectTrigger>
            <SelectValue placeholder="Select category" />
          </SelectTrigger>
          <SelectContent>
            {categories.map((c) => (
              <SelectItem key={c.slug} value={c.slug}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="p-price">{hasVariants ? "Product price (৳)" : "Price (৳)"}</Label>
        <Input
          id="p-price"
          type="number"
          min={0}
          step="1"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          placeholder="Enter price"
          required
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="p-original-price">Original Price (৳, optional)</Label>
        <Input
          id="p-original-price"
          type="number"
          min={0}
          step="1"
          value={originalPrice}
          onChange={(e) => setOriginalPrice(e.target.value)}
          placeholder="Only for a discount"
          aria-describedby="p-original-price-hint"
        />
        <p id="p-original-price-hint" className="text-[11px] text-muted-foreground">
          Set the price before the discount to show this listing in Offers. Must be higher than the
          price above.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label>Condition</Label>
        <Select value={condition} onValueChange={setCondition} required>
          <SelectTrigger>
            <SelectValue placeholder="Select condition" />
          </SelectTrigger>
          <SelectContent>
            {productConditions.map((c) => (
              <SelectItem key={c} value={c}>
                {c === "new" ? "New" : c === "like-new" ? "Like new" : "Used"}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <VariantEditor value={variants} onChange={setVariants} basePrice={price} />

      <div className="space-y-1.5">
        <Label htmlFor="p-images">Product Images</Label>
        <label
          htmlFor="p-images"
          className="flex h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-primary/40 bg-primary-soft/30 text-xs font-medium text-primary"
        >
          <ImagePlus className="size-5" aria-hidden="true" />
          {files.length > 0 ? `${files.length} image(s) selected` : "Add Images"}
        </label>
        <input
          id="p-images"
          type="file"
          accept="image/*"
          multiple
          className="sr-only"
          onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 3))}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="p-desc">Description</Label>
        <Textarea
          id="p-desc"
          value={description}
          onChange={(e) => setDescription(e.target.value.slice(0, 500))}
          placeholder="Describe your product"
          rows={4}
        />
        <p className="text-right text-[11px] text-muted-foreground">{description.length}/500</p>
      </div>

      {hasVariants ? (
        <p className="text-xs text-muted-foreground">
          Availability follows your variant stock: the listing shows as out of stock when every
          variant reaches 0.
        </p>
      ) : (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={inStock}
            onChange={(e) => setInStock(e.target.checked)}
            className="size-4 accent-current text-primary"
          />
          In stock
        </label>
      )}

      <div className="flex items-start justify-between gap-3 rounded-xl border border-border p-3">
        <div>
          <Label htmlFor="p-online-pay" className="text-sm font-semibold">
            Enable Online Payment
          </Label>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Buyers can pay with your bKash/Nagad from{" "}
            <Link
              to="/sell/dashboard/settings"
              className="font-semibold text-primary hover:underline"
            >
              Settings
            </Link>
            . Cash on delivery is always available.
          </p>
        </div>
        <Switch id="p-online-pay" checked={onlinePayment} onCheckedChange={setOnlinePayment} />
      </div>

      <Button type="submit" className="w-full" disabled={busy || !category || !condition}>
        {busy && <Loader2 className="mr-2 size-4 animate-spin" />}
        {product ? "Save Changes" : "Publish Product"}
      </Button>
    </form>
  );
}
