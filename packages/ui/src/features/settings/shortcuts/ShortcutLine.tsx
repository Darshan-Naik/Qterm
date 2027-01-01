import type { ReactNode, Ref } from "react";
import { cn } from "@/lib/utils";

/** One line of the shortcuts page: what the keys do, and the keys. */
export function ShortcutLine({
  ref,
  label,
  note,
  warning,
  rowId,
  active,
  children,
}: {
  ref?: Ref<HTMLDivElement>;
  label: string;
  note?: ReactNode;
  /** The note is something the user should act on. */
  warning?: boolean;
  /** Where the search in Settings lands. */
  rowId?: string;
  active?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      ref={ref}
      data-settings-row={rowId}
      className={cn("group flex min-h-11 items-center gap-3 px-5 py-1.5 transition-colors", active && "bg-hover")}
    >
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium">{label}</div>
        {note ? <div className={cn("text-xs", warning ? "text-status-waiting" : "text-muted-foreground")}>{note}</div> : null}
      </div>
      <div className="flex shrink-0 items-center gap-1">{children}</div>
    </div>
  );
}
