import type { ReactNode } from "react";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export function GitIconButton({
  label,
  disabled,
  danger,
  active,
  onClick,
  children,
  "data-tool-search": toolSearch,
}: {
  label: string;
  disabled?: boolean;
  danger?: boolean;
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
  /** Opens the view's search: ⌘F in the panel presses it. */
  "data-tool-search"?: string;
}) {
  return (
    <WithTooltip label={label}>
      <button
        type="button"
        disabled={disabled}
        aria-label={label}
        aria-pressed={active}
        data-tool-search={toolSearch}
        className={cn(
          "flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground",
          "hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
          danger && "hover:text-destructive",
          active && "text-foreground",
          "disabled:pointer-events-none disabled:opacity-40"
        )}
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
      >
        {children}
      </button>
    </WithTooltip>
  );
}
