import { ChevronRight, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export type GitHeaderAction = {
  id: string;
  label: string;
  danger?: boolean;
  onClick: () => void;
};

export function GitFileGroupHeader({
  label,
  count,
  busy,
  actions = [],
  folded,
  onToggleFold,
  vtProps,
}: {
  label: string;
  count: number;
  busy: string | null;
  actions?: GitHeaderAction[];
  /** With onToggleFold, the label folds the section. */
  folded?: boolean;
  onToggleFold?: () => void;
  /** Lets the header take part in its list's glides. */
  vtProps?: Record<string, string>;
}) {
  return (
    <div {...vtProps} className="sticky top-0 z-10 flex items-center justify-between gap-2 bg-sidebar px-3 py-2">
      {onToggleFold ? (
        <button
          type="button"
          onClick={onToggleFold}
          aria-expanded={!folded}
          className="-ml-1 flex min-w-0 cursor-pointer pointer-coarse:min-h-10 items-center gap-0.5 text-meta text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronRight className={cn("size-3 shrink-0 transition-transform", !folded && "rotate-90")} />
          <span className="truncate">
            {label}
            <span className="tabular-nums"> {count}</span>
          </span>
        </button>
      ) : (
        <span className="text-meta text-muted-foreground">
          {label}
          <span className="tabular-nums"> {count}</span>
        </span>
      )}
      {actions.length > 0 ? (
        <div className="flex shrink-0 items-center gap-2.5">
          {actions.map((a) => (
            <button
              key={a.id}
              type="button"
              disabled={!!busy}
              className={cn(
                "cursor-pointer pointer-coarse:min-h-10 text-meta text-muted-foreground hover:text-foreground disabled:opacity-50",
                a.danger && "hover:text-destructive"
              )}
              onClick={a.onClick}
            >
              {busy === a.id ? <Loader2 className="inline size-3 animate-spin" /> : a.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
