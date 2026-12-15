import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Expand } from "lucide-react";
import {
  cloudSrcSet,
  cloudThumb,
  PRODUCT_PHOTO_FALLBACK,
  PRODUCT_PHOTO_SIZES,
  PRODUCT_PHOTO_WIDTHS,
  THUMB_WIDTH,
} from "@shared/images";
import { ImageViewer } from "@/components/commerce/ImageViewer";
import { useImageFallback } from "@/lib/useImageFallback";
import { cn } from "@/lib/utils";

/** Mouse pointers that can hover: they get the magnifier over the photo. */
const canHoverZoom = () =>
  typeof window !== "undefined" && window.matchMedia("(hover: hover) and (pointer: fine)").matches;

/**
 * A product's photos: the main photo (magnified under a mouse pointer), arrows and swipe
 * between photos, thumbnails, and a tap or click opens the full-screen zoom viewer.
 *
 * The first photo uses exactly the copies the server preloads for product pages
 * (shared/seo.ts productPhotoPreload), so it isn't downloaded twice.
 */
export function ProductGallery({
  images,
  name,
  fallback,
  className,
}: {
  /** Original photo addresses, in the seller's order. */
  images: string[];
  name: string;
  /** Shown when there is no photo or it fails to load. */
  fallback: ReactNode;
  /** Classes for the photo frame (background tint). */
  className?: string;
}) {
  const count = images.length;
  const [index, setIndex] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [lens, setLens] = useState<{ x: number; y: number } | null>(null);
  /** Direction of the last change of photo: the new one slides in from that side. */
  const [dir, setDir] = useState(0);
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null);
  const swiped = useRef(false);
  const active = images[Math.min(index, count - 1)];
  const img = useImageFallback(active);

  const go = (step: number) => {
    setDir(step);
    setIndex((i) => (i + step + count) % count);
  };
  const pick = (i: number) => {
    setDir(i > index ? 1 : i < index ? -1 : 0);
    setIndex(i);
  };

  const onPointerDown = (e: PointerEvent) => {
    swiped.current = false;
    if (e.pointerType !== "mouse") swipe.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType !== "mouse" || !canHoverZoom()) return;
    const r = e.currentTarget.getBoundingClientRect();
    setLens({
      x: ((e.clientX - r.left) / r.width) * 100,
      y: ((e.clientY - r.top) / r.height) * 100,
    });
  };
  const onPointerUp = (e: PointerEvent) => {
    const start = swipe.current;
    swipe.current = null;
    if (!start || start.id !== e.pointerId || count < 2) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      swiped.current = true;
      go(dx < 0 ? 1 : -1);
    }
  };

  const showPhoto = Boolean(active) && img.showImage;
  const arrow =
    "absolute top-1/2 z-10 grid size-10 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-surface/90 text-foreground shadow-[0_4px_14px_oklch(0.22_0.05_265/18%)] transition-[opacity,transform] hover:scale-105 focus-visible:opacity-100 md:opacity-0 md:group-hover/gallery:opacity-100";

  return (
    <div>
      <div
        style={{ viewTransitionName: "product-hero" }}
        className={cn(
          "group/gallery relative grid aspect-square w-full place-items-center overflow-hidden rounded-3xl border border-border bg-gradient-to-br",
          className,
        )}
      >
        {showPhoto ? (
          <button
            type="button"
            aria-label={
              count > 1
                ? `View photo ${index + 1} of ${count} full screen`
                : "View photo full screen"
            }
            className="relative block size-full cursor-zoom-in overflow-hidden touch-pan-y"
            onClick={() => {
              if (swiped.current) return;
              setLens(null);
              setViewerOpen(true);
            }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerLeave={() => setLens(null)}
          >
            {/* The same photo, blurred, fills the frame behind it: a portrait or
                landscape photo is shown whole (never cropped) without empty bars. Same
                file as the photo itself, so nothing extra is downloaded. */}
            <img
              key={`${active}-backdrop`}
              src={cloudThumb(active!, PRODUCT_PHOTO_FALLBACK)}
              srcSet={cloudSrcSet(active, PRODUCT_PHOTO_WIDTHS)}
              sizes={PRODUCT_PHOTO_SIZES}
              alt=""
              aria-hidden="true"
              draggable={false}
              className="pointer-events-none absolute inset-0 size-full scale-110 object-cover opacity-45 blur-2xl saturate-150"
            />
            <img
              key={active}
              src={cloudThumb(active!, PRODUCT_PHOTO_FALLBACK)}
              srcSet={cloudSrcSet(active, PRODUCT_PHOTO_WIDTHS)}
              // Magnified 2×: ask for a copy twice the size so it stays sharp.
              sizes={lens ? "1200px" : PRODUCT_PHOTO_SIZES}
              alt={count > 1 ? `${name}, photo ${index + 1} of ${count}` : name}
              fetchPriority={index === 0 ? "high" : undefined}
              draggable={false}
              onError={img.onError}
              className={cn(
                "relative size-full object-contain transition-transform duration-200 ease-out motion-reduce:animate-none",
                dir > 0
                  ? "animate-in fade-in-0 slide-in-from-right-6 duration-200"
                  : dir < 0
                    ? "animate-in fade-in-0 slide-in-from-left-6 duration-200"
                    : undefined,
              )}
              style={
                lens
                  ? { transform: "scale(2)", transformOrigin: `${lens.x}% ${lens.y}%` }
                  : undefined
              }
            />
          </button>
        ) : (
          fallback
        )}

        {showPhoto && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-3 right-3 grid size-9 place-items-center rounded-full bg-surface/90 text-foreground shadow-[0_4px_14px_oklch(0.22_0.05_265/18%)] transition-opacity group-hover/gallery:opacity-0"
          >
            <Expand className="size-4" />
          </span>
        )}

        {count > 1 && (
          <>
            <span className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-ink/75 px-2.5 py-1 text-xs font-medium tabular-nums text-ink-foreground">
              {index + 1} / {count}
            </span>
            <button
              type="button"
              aria-label="Previous photo"
              className={cn(arrow, "left-3")}
              onClick={() => go(-1)}
            >
              <ChevronLeft className="size-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Next photo"
              className={cn(arrow, "right-3")}
              onClick={() => go(1)}
            >
              <ChevronRight className="size-5" aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {count > 1 && (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {images.map((url, i) => (
            <button
              key={url + i}
              type="button"
              aria-label={`Show photo ${i + 1} of ${count}`}
              aria-current={i === index ? "true" : undefined}
              onClick={() => pick(i)}
              className={cn(
                "size-16 shrink-0 cursor-pointer overflow-hidden rounded-xl border-2 bg-muted transition-[border-color,opacity] sm:size-18",
                i === index ? "border-primary" : "border-transparent opacity-70 hover:opacity-100",
              )}
            >
              <img
                src={cloudThumb(url, THUMB_WIDTH)}
                alt=""
                loading="lazy"
                className="size-full object-cover"
              />
            </button>
          ))}
        </div>
      )}

      {count > 0 && (
        <ImageViewer
          images={images}
          name={name}
          index={Math.min(index, count - 1)}
          onIndexChange={setIndex}
          open={viewerOpen}
          onOpenChange={setViewerOpen}
        />
      )}
    </div>
  );
}
