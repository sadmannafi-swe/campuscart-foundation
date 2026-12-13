import { AlertTriangle, Truck, Zap } from "lucide-react";
import { DEFAULT_ZONES } from "@shared/delivery";
import {
  activeDelay,
  beforeCutoff,
  daysText,
  formatCutoff,
  formatDay,
  sameDayOffer,
  type DeliveryTimeSettings,
  type OrderDeliveryPromise,
} from "@shared/deliveryTime";
import { cn } from "@/lib/utils";

const zoneNames = (keys: string[]) =>
  keys.map((k) => DEFAULT_ZONES.find((z) => z.key === k)?.name ?? k).join(", ");

/** A seller's delay notice: shown instead of a guarantee, never as one. */
function DelayNoticeBox({ message, until }: { message: string; until: string }) {
  return (
    <p className="flex items-start gap-2 rounded-[12px] border border-warning/40 bg-warning/10 p-2.5 text-xs text-warning-foreground">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>
        <span className="font-semibold">Delivery delay notice (until {formatDay(until)}):</span>{" "}
        {message}
        <span className="mt-0.5 block opacity-80">
          The usual delivery time isn't guaranteed while this notice is up.
        </span>
      </span>
    </p>
  );
}

/**
 * What a store promises about delivery, from its settings: the guaranteed maximum days,
 * a running delay notice (which replaces the guarantee), and same-day delivery with its
 * cutoff. `productIds` limits same-day to the products in view. Renders nothing when the
 * store has set none of these.
 */
export function DeliveryEstimate({
  settings,
  productIds,
  className,
  compact = false,
}: {
  settings: DeliveryTimeSettings | null | undefined;
  productIds?: string[];
  className?: string;
  compact?: boolean;
}) {
  const now = new Date();
  const delay = activeDelay(settings, now);
  const maxDays = settings?.max_days ?? null;
  const sd = sameDayOffer(settings, now);
  const sdCovers =
    !!sd &&
    (sd.products === "all" ||
      !productIds?.length ||
      productIds.every((id) => (sd.products as string[]).includes(id)));
  if (!delay && !maxDays && !sdCovers) return null;
  return (
    <div className={cn("space-y-2", className)}>
      {delay ? (
        <DelayNoticeBox message={delay.message} until={delay.until} />
      ) : (
        maxDays && (
          <p className="flex items-center gap-2 text-sm">
            <Truck className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span>
              Guaranteed delivery within <span className="font-semibold">{daysText(maxDays)}</span>
            </span>
          </p>
        )
      )}
      {sd && sdCovers && (
        <p className="flex items-start gap-2 text-sm">
          <Zap className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <span>
            Same-day delivery for orders before{" "}
            <span className="font-semibold">{formatCutoff(sd.cutoff)}</span>
            {sd.zones.length > 0 && !compact && <> to {zoneNames(sd.zones)}</>}
            {!beforeCutoff(sd.cutoff, now) && (
              <span className="block text-xs text-muted-foreground">
                Today's cutoff has passed — orders now aren't same-day unless you and the seller
                agree on it.
              </span>
            )}
          </span>
        </p>
      )}
    </div>
  );
}

/** The promise saved on an order when it was placed (orders without one show nothing). */
export function OrderPromise({
  promise,
  className,
}: {
  promise: OrderDeliveryPromise | null | undefined;
  className?: string;
}) {
  if (!promise) return null;
  const { delay, deliver_by, max_days, same_day, same_day_cutoff } = promise;
  if (!delay && !max_days && !same_day) return null;
  return (
    <div className={cn("space-y-1.5 text-xs", className)}>
      {same_day && (
        <p className="flex items-center gap-1.5 font-semibold text-primary">
          <Zap className="size-3.5" aria-hidden="true" /> Same-day delivery
          {same_day_cutoff && (
            <span className="font-normal text-muted-foreground">
              (placed before {formatCutoff(same_day_cutoff)})
            </span>
          )}
        </p>
      )}
      {delay ? (
        <DelayNoticeBox message={delay.message} until={delay.until} />
      ) : (
        !same_day &&
        max_days && (
          <p className="flex items-center gap-1.5">
            <Truck className="size-3.5 text-primary" aria-hidden="true" />
            Guaranteed within {daysText(max_days)}
            {deliver_by && (
              <span className="text-muted-foreground">· by {formatDay(deliver_by)}</span>
            )}
          </p>
        )
      )}
    </div>
  );
}
