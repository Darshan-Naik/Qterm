import type { ReactNode } from "react";

/** A heading and a card of rows. */
export function SettingsGroup({ title, action, children }: { title?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section>
      {title || action ? (
        <div className="mb-2 flex min-h-5 items-end justify-between gap-4 px-1">
          {title ? (
            <h2 className="text-meta font-semibold uppercase tracking-[0.1em] text-muted-foreground">{title}</h2>
          ) : null}
          {action}
        </div>
      ) : null}
      <div className="divide-y divide-border/40 overflow-hidden rounded-lg border border-border/60 bg-card/40">{children}</div>
    </section>
  );
}
