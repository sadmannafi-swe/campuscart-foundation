import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, Minus, Plus, RotateCcw, X } from "lucide-react";
import { cloudSrcSet, cloudThumb, THUMB_WIDTH, VIEWER_WIDTHS } from "@shared/images";
import { clampView, MAX_ZOOM, TAP_ZOOM, zoomAt, type View } from "@/lib/zoom";
import { cn } from "@/lib/utils";

const FIT: View = { s: 1, x: 0, y: 0 };

type Point = { x: number; y: number };

/**
 * Full-screen photo viewer with zoom: click (mouse) or double-tap (touch) zooms in at
 * that spot and back out; pinch or the scroll wheel zooms smoothly; drag moves a zoomed
 * photo; swipe or the arrow keys change photos; + / − / 0 zoom from the keyboard.
 */
export function ImageViewer({
  images,
  name,
  index,
  onIndexChange,
  open,
  onOpenChange,
}: {
  images: string[];
  name: string;
  index: number;
  onIndexChange: (index: number) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const count = images.length;
  const src = images[index];
  const [view, setView] = useState<View>(FIT);
  const [gesture, setGesture] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const viewRef = useRef(view);
  viewRef.current = view;

  const pointers = useRef(new Map<number, Point>());
  const g = useRef({
    down: { x: 0, y: 0, t: 0 },
    moved: false,
    pinch: null as null | { dist: number; mid: Point; view: View },
    lastTap: { x: 0, y: 0, t: 0 },
  });

  // Each photo opens fitted to the screen.
  useEffect(() => setView(FIT), [index, open]);

  const sizes = () => {
    const stage = stageRef.current;
    const img = imgRef.current;
    return {
      stage: { w: stage?.clientWidth ?? 0, h: stage?.clientHeight ?? 0 },
      photo: { w: img?.offsetWidth ?? 0, h: img?.offsetHeight ?? 0 },
    };
  };
  /** A screen point as px from the stage's centre. */
  const local = (clientX: number, clientY: number): Point => {
    const r = stageRef.current!.getBoundingClientRect();
    return { x: clientX - r.left - r.width / 2, y: clientY - r.top - r.height / 2 };
  };
  const zoomTo = useCallback((s: number, p: Point = { x: 0, y: 0 }) => {
    const { photo, stage } = sizes();
    setView((v) => zoomAt(v, p, s, photo, stage));
  }, []);

  const go = useCallback(
    (step: number) => {
      if (count < 2) return;
      onIndexChange((index + step + count) % count);
    },
    [count, index, onIndexChange],
  );

  // Scroll-wheel zoom needs a non-passive listener to stop the page scrolling.
  useEffect(() => {
    const stage = stageRef.current;
    if (!open || !stage) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { photo, stage: box } = sizes();
      const p = local(e.clientX, e.clientY);
      setView((v) => zoomAt(v, p, v.s * Math.exp(-e.deltaY * 0.0025), photo, box));
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  });

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setGesture(true);
    if (pointers.current.size === 1) {
      g.current.down = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      g.current.moved = false;
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()] as [Point, Point];
      g.current.moved = true;
      g.current.pinch = {
        dist: Math.hypot(a.x - b.x, a.y - b.y),
        mid: local((a.x + b.x) / 2, (a.y + b.y) / 2),
        view: viewRef.current,
      };
    }
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const last = pointers.current.get(e.pointerId);
    if (!last) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const { down, pinch } = g.current;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) g.current.moved = true;
    const { photo, stage } = sizes();
    if (pinch && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()] as [Point, Point];
      const mid = local((a.x + b.x) / 2, (a.y + b.y) / 2);
      const s = Math.min(
        MAX_ZOOM,
        Math.max(1, (pinch.view.s * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.dist),
      );
      const k = s / pinch.view.s;
      setView(
        clampView(
          {
            s,
            x: mid.x - (pinch.mid.x - pinch.view.x) * k,
            y: mid.y - (pinch.mid.y - pinch.view.y) * k,
          },
          photo,
          stage,
        ),
      );
    } else if (viewRef.current.s > 1) {
      const v = viewRef.current;
      setView(
        clampView(
          { s: v.s, x: v.x + e.clientX - last.x, y: v.y + e.clientY - last.y },
          photo,
          stage,
        ),
      );
    }
  };

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.delete(e.pointerId);
    if (pointers.current.size > 0) return;
    setGesture(false);
    const { down, moved, pinch, lastTap } = g.current;
    g.current.pinch = null;
    if (pinch || e.type === "pointercancel") return;
    const dx = e.clientX - down.x;
    const dy = e.clientY - down.y;
    const zoomed = viewRef.current.s > 1;
    // Swipe to the next or previous photo when not zoomed in.
    if (moved) {
      if (!zoomed && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
      return;
    }
    if (e.timeStamp - down.t > 400) return;
    const p = local(e.clientX, e.clientY);
    const toggle = () => (zoomed ? setView(FIT) : zoomTo(TAP_ZOOM, p));
    if (e.pointerType === "mouse") return toggle();
    // Touch: a double tap zooms, so a single tap stays free for the controls.
    const near = Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30;
    if (e.timeStamp - lastTap.t < 320 && near) {
      g.current.lastTap = { x: 0, y: 0, t: 0 };
      toggle();
    } else {
      g.current.lastTap = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") go(1);
    else if (e.key === "ArrowLeft") go(-1);
    else if (e.key === "+" || e.key === "=") zoomTo(viewRef.current.s * 1.5);
    else if (e.key === "-") zoomTo(viewRef.current.s / 1.5);
    else if (e.key === "0") setView(FIT);
    else return;
    e.preventDefault();
  };

  const zoomed = view.s > 1.01;
  const control =
    "grid size-11 cursor-pointer place-items-center rounded-full bg-black/60 text-white ring-1 ring-white/20 backdrop-blur transition-colors hover:bg-black/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-default disabled:opacity-40";

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          onKeyDown={onKeyDown}
          className="fixed inset-0 z-50 flex flex-col bg-[oklch(0.14_0.01_265)] text-white outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0"
        >
          <DialogPrimitive.Title className="sr-only">
            {count > 1 ? `${name}, photo ${index + 1} of ${count}` : name}
          </DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">
            Tap or click the photo to zoom in, pinch or scroll to zoom further, and drag to move
            around. {count > 1 ? "Use the arrow keys or swipe to change photos." : ""}
          </DialogPrimitive.Description>

          <div className="flex items-center justify-between gap-3 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2">
            <p className="min-w-0 truncate text-sm text-white/80">
              {count > 1 && (
                <span className="mr-2 rounded-full bg-white/12 px-2 py-0.5 tabular-nums text-white">
                  {index + 1} / {count}
                </span>
              )}
              {name}
            </p>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                className={cn(control, "max-sm:hidden")}
                aria-label="Zoom out"
                disabled={!zoomed}
                onClick={() => zoomTo(view.s / 1.5)}
              >
                <Minus className="size-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                className={cn(control, "max-sm:hidden")}
                aria-label="Zoom in"
                disabled={view.s >= MAX_ZOOM}
                onClick={() => zoomTo(view.s * 1.5)}
              >
                <Plus className="size-5" aria-hidden="true" />
              </button>
              {zoomed && (
                <button
                  type="button"
                  className={control}
                  aria-label="Fit to screen"
                  onClick={() => setView(FIT)}
                >
                  <RotateCcw className="size-5" aria-hidden="true" />
                </button>
              )}
              <DialogPrimitive.Close className={control} aria-label="Close photo viewer">
                <X className="size-5" aria-hidden="true" />
              </DialogPrimitive.Close>
            </div>
          </div>

          <div
            ref={stageRef}
            data-testid="image-viewer-stage"
            className={cn(
              "relative flex min-h-0 flex-1 touch-none select-none items-center justify-center overflow-hidden",
              zoomed ? (gesture ? "cursor-grabbing" : "cursor-zoom-out") : "cursor-zoom-in",
            )}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          >
            {src && (
              <img
                ref={imgRef}
                key={src}
                src={cloudThumb(src, 1600)}
                srcSet={cloudSrcSet(src, VIEWER_WIDTHS)}
                // Zoomed in, ask for a copy big enough to stay sharp.
                sizes={`${Math.min(MAX_ZOOM, Math.ceil(view.s)) * 100}vw`}
                alt={count > 1 ? `${name}, photo ${index + 1} of ${count}` : name}
                draggable={false}
                className="max-h-full max-w-full object-contain will-change-transform"
                style={{
                  transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.s})`,
                  transition: gesture ? "none" : "transform 200ms ease-out",
                }}
              />
            )}
            {count > 1 && (
              <>
                <button
                  type="button"
                  className={cn(control, "absolute left-3 top-1/2 -translate-y-1/2 max-sm:hidden")}
                  aria-label="Previous photo"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => go(-1)}
                >
                  <ChevronLeft className="size-6" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={cn(control, "absolute right-3 top-1/2 -translate-y-1/2 max-sm:hidden")}
                  aria-label="Next photo"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => go(1)}
                >
                  <ChevronRight className="size-6" aria-hidden="true" />
                </button>
              </>
            )}
          </div>

          {count > 1 && (
            <div className="flex justify-center gap-2 overflow-x-auto px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              {images.map((url, i) => (
                <button
                  key={url + i}
                  type="button"
                  aria-label={`Show photo ${i + 1} of ${count}`}
                  aria-current={i === index ? "true" : undefined}
                  onClick={() => onIndexChange(i)}
                  className={cn(
                    "size-14 shrink-0 cursor-pointer overflow-hidden rounded-lg border-2 transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
                    i === index ? "border-white" : "border-transparent opacity-55 hover:opacity-90",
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
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
