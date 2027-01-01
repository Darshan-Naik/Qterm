import type { ReactNode } from "react";
import { FileWarning } from "lucide-react";
import { cn } from "@/lib/utils";

export type DiskNoticeAction = { label: string; onClick: () => void; pressed?: boolean };

/**
 * One quiet line over text being edited when the place it lives no longer holds
 * what the user started from: what happened, and what can be done.
 */
export function DiskNotice({
  children,
  detail,
  actions,
  boxed = false,
}: {
  /** What happened, in a few words: "Changed on disk". */
  children: ReactNode;
  /** More of it, as a tooltip. */
  detail?: string;
  actions: DiskNoticeAction[];
  /** Stands alone in a form rather than under a toolbar. */
  boxed?: boolean;
}) {
  return (
    <div
      role="status"
      className={cn(
        "flex shrink-0 items-center gap-1 bg-muted/40 px-3 py-1 text-meta text-muted-foreground",
        // In a narrow panel the buttons go under the words.
        boxed ? "flex-wrap rounded-md border border-border/60" : "border-b border-border/40"
      )}
    >
      <FileWarning className="mr-1 size-3.5 shrink-0 text-status-waiting" />
      <span
        title={detail}
        className={cn(
          "font-medium text-foreground/85",
          boxed ? "flex-auto whitespace-nowrap" : "min-w-0 flex-1 truncate"
        )}
      >
        {children}
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-1">
        {actions.map(({ label, onClick, pressed }) => (
          <button
            key={label}
            type="button"
            onClick={onClick}
            aria-pressed={pressed}
            className={cn(
              "shrink-0 rounded-md px-1.5 py-0.5 font-medium transition-colors hover:bg-hover hover:text-foreground focus-ring",
              pressed && "bg-accent text-foreground"
            )}
          >
            {label}
          </button>
        ))}
      </span>
    </div>
  );
}
