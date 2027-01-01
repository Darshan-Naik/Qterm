import { useId, type ReactNode } from "react";

/** Computers to pick one from while adding a machine, under where they were found. */
export function MachineSuggestions({ from, children }: { from: string; children: ReactNode }) {
  const headingId = useId();
  return (
    <div role="group" aria-labelledby={headingId}>
      <div id={headingId} className="text-meta font-semibold uppercase tracking-[0.1em] text-muted-foreground">
        {from}
      </div>
      {/* Room around the buttons for their focus ring, which scrolling would clip. */}
      <div className="-mx-1 mt-0.5 flex max-h-26 flex-wrap gap-1.5 overflow-y-auto p-1">{children}</div>
    </div>
  );
}
