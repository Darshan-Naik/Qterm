import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type FormGridProps = {
  className?: string;
  children: ReactNode;
};

/**
 * Two-column grid for `FormRow`s: the label column fits the widest label in
 * this form (no fixed void beside short names), and stacks on narrow viewports.
 */
export function FormGrid({ className, children }: FormGridProps) {
  return (
    <div
      className={cn(
        "grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-3 narrow:grid-cols-1 narrow:gap-y-1",
        className
      )}
    >
      {children}
    </div>
  );
}
