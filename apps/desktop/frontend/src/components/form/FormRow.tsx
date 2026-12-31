import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type FormRowProps = {
  label: string;
  /** Beside a control lower than a field (a segmented choice, a switch), so both sit on one line. */
  compact?: boolean;
  children: ReactNode;
};

/** A labelled row of a setup form: the New tab's settings and each kind's own dialog, so they read as one family. */
export function FormRow({ label, compact, children }: FormRowProps) {
  return (
    <div className="flex items-start gap-3">
      <span className={cn("w-[84px] shrink-0 text-meta font-medium text-muted-foreground", compact ? "pt-1.5" : "pt-[9px]")}>
        {label}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
