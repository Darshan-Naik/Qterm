import type { ReactNode } from "react";

/** A labelled row of the New tab's per-kind settings. */
export function SetupRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-4">
      <span className="w-20 shrink-0 pt-2 text-[12.5px] text-muted-foreground">{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
