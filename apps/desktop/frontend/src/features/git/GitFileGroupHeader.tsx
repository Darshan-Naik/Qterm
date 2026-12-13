import { Loader2 } from "lucide-react";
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
}: {
  label: string;
  count: number;
  busy: string | null;
  actions?: GitHeaderAction[];
}) {
  return (
    <div className="sticky top-0 z-10 flex items-center justify-between gap-2 bg-sidebar px-3 py-2">
      <span className="text-[11px] text-muted-foreground">
        {label}
        <span className="tabular-nums"> {count}</span>
      </span>
      {actions.length > 0 ? (
        <div className="flex shrink-0 items-center gap-2.5">
          {actions.map((a) => (
            <button
              key={a.id}
              type="button"
              disabled={!!busy}
              className={cn(
                "cursor-pointer text-[11px] text-muted-foreground hover:text-foreground disabled:opacity-50",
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
