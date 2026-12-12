import type { Product } from "@/lib/types";
import { ProductCard } from "@/components/commerce/ProductCard";
import { cn } from "@/lib/utils";
import { Reveal } from "@/components/motion/Reveal";

/** `priorityCount`: how many leading cards load their photos at once (the first screenful). */
export function ProductGrid({
  products,
  className,
  priorityCount = 0,
}: {
  products: Product[];
  className?: string;
  priorityCount?: number;
}) {
  return (
    <div
      className={cn(
        "focus-group grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6",
        className,
      )}
    >
      {products.map((product, i) => (
        <Reveal key={product.id} delay={(i % 5) * 60} className="h-full">
          <ProductCard
            product={product}
            className="h-full"
            priority={
              i < Math.min(2, priorityCount) ? "high" : i < priorityCount ? "eager" : undefined
            }
          />
        </Reveal>
      ))}
    </div>
  );
}
