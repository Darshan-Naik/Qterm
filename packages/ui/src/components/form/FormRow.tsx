import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type FormRowProps = {
  label: string;
  /** Beside a control lower than a field (a segmented choice, a switch), so both sit on one line. */
  compact?: boolean;
  children: ReactNode;
};

/** A labelled row of a `FormGrid`: the New tab's settings and each kind's own dialog, so they read as one family. */
export function FormRow({ label, compact, children }: FormRowProps) {
  return (
    <>
      <span
        className={cn(
          "shrink-0 whitespace-nowrap text-xs font-medium text-muted-foreground narrow:mt-2 narrow:pt-0 first:narrow:mt-0",
          compact ? "pt-1.5" : "pt-[7px]"
        )}
      >
        {label}
      </span>
      <div className="min-w-0">{children}</div>
    </>
  );
}
