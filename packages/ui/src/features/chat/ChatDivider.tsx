import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type ChatDividerProps = {
  children: ReactNode;
  /** Hasn't happened yet: drawn dashed. */
  pending?: boolean;
};

/**
 * Where the conversation changed hands: what is above stays readable, but is
 * not what the agent below has in front of it.
 */
export function ChatDivider({ children, pending = false }: ChatDividerProps) {
  const line = cn("flex-1 border-t border-border/60", pending && "border-dashed");
  return (
    <div className="my-2 flex items-center gap-3 text-xs text-muted-foreground">
      <div className={line} />
      <span
        className={cn(
          "inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border border-border/60 px-2.5 py-0.5",
          pending ? "border-dashed" : "bg-muted/30 text-foreground/80"
        )}
      >
        {children}
      </span>
      <div className={line} />
    </div>
  );
}
