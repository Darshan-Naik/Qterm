import type { ReactNode } from "react";

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <div className="mb-2 px-0.5 text-meta font-medium uppercase tracking-wide text-muted-foreground">
      {children}
    </div>
  );
}
