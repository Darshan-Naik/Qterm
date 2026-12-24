import type { ReactNode } from "react";

/**
 * Where the conversation changed hands: what is above stays readable, but is
 * not what the agent below has in front of it.
 */
export function ChatDivider({ children }: { children: ReactNode }) {
  return (
    <div className="my-2 flex items-center gap-3 text-[11.5px] text-muted-foreground">
      <div className="h-px flex-1 bg-border/60" />
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border/60 bg-muted/30 px-2.5 py-0.5 text-foreground/80">
        {children}
      </span>
      <div className="h-px flex-1 bg-border/60" />
    </div>
  );
}
