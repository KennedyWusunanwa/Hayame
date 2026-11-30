import * as React from "react";
import { Input, type InputProps } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type DateInputProps = Omit<InputProps, "type"> & {
  /** Shown inside the field on iPhone while no date is chosen (Safari leaves it blank). */
  emptyHint?: string;
};

/**
 * A date field that behaves the same in every browser. iPhone Safari draws a
 * date field at its own size (wider than its column, taller than other fields)
 * and shows nothing at all while it is empty; see the matching rules in
 * globals.css. Use this instead of `<Input type="date">`.
 */
const DateInput = React.forwardRef<HTMLInputElement, DateInputProps>(
  ({ className, value, emptyHint = "Select date", ...props }, ref) => (
    <span className="relative block min-w-0">
      <Input ref={ref} type="date" value={value} className={cn("min-w-0", className)} {...props} />
      {value ? null : (
        <span aria-hidden="true" className="date-empty-hint">
          {emptyHint}
        </span>
      )}
    </span>
  ),
);
DateInput.displayName = "DateInput";

export { DateInput };
