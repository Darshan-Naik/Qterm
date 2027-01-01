import type { ReactNode } from "react";

/** A row of a machine's page: what it is, a line under it, and what can be done. */
export function MockMachineRow({ name, hint, control }: { name: string; hint: string; control?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
      <span className="min-w-0">
        <span className="block truncate text-[12.5px] font-medium text-foreground">{name}</span>
        <span className="block truncate text-[11px] text-muted-foreground">{hint}</span>
      </span>
      {control ? (
        <span className="shrink-0 rounded-md border border-white/12 px-2 py-1 text-[11px] text-foreground/90">{control}</span>
      ) : null}
    </div>
  );
}
