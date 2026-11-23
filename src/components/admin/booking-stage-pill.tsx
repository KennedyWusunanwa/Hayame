import { STAGE_META, type BookingStage } from "@/lib/admin-bookings";
import { cn } from "@/lib/utils";

/** The stage of a booking (Upcoming, On a trip, Returns today...) as a coloured pill. */
export function BookingStagePill({ stage, className }: { stage: BookingStage; className?: string }) {
  const meta = STAGE_META[stage];
  return (
    <span className={cn("inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold", meta.className, className)}>
      {meta.label}
    </span>
  );
}
