import { Loader2, Minus, Plus, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { GitIconButton } from "./GitIconButton";

/** Hover actions at the end of a change row: stage or unstage, and discard. */
export function GitRowActions({
  action,
  spinning,
  disabled,
  subject,
  onToggle,
  onDiscard,
}: {
  action: "stage" | "unstage";
  spinning: boolean;
  disabled: boolean;
  /** "file" or "folder", for the tooltips. */
  subject: "file" | "folder";
  onToggle: () => void;
  onDiscard: () => void;
}) {
  return (
    <div
      className={cn(
        "absolute inset-y-0 right-1 flex items-center gap-0.5 bg-gradient-to-l from-sidebar from-60% to-transparent pl-5 group-hover/row:from-accent",
        spinning
          ? "opacity-100"
          : "pointer-events-none opacity-0 group-hover/row:pointer-events-auto group-hover/row:opacity-100 group-focus-within/row:pointer-events-auto group-focus-within/row:opacity-100"
      )}
    >
      {spinning ? (
        <Loader2 className="mx-1.5 size-3.5 animate-spin text-muted-foreground" />
      ) : (
        <>
          <GitIconButton label={`Discard ${subject}`} disabled={disabled} danger onClick={onDiscard}>
            <Undo2 className="size-3.5" />
          </GitIconButton>
          <GitIconButton
            label={action === "stage" ? `Stage ${subject}` : `Unstage ${subject}`}
            disabled={disabled}
            onClick={onToggle}
          >
            {action === "stage" ? <Plus className="size-3.5" /> : <Minus className="size-3.5" />}
          </GitIconButton>
        </>
      )}
    </div>
  );
}
