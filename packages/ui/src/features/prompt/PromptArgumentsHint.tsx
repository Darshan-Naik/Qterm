import { cn } from "@/lib/utils";
import { PLACEMENT, type PromptMenuPlacement } from "./promptMenuPlacement";

/** What a command takes, said where the menu was until the first of it is typed. */
export function PromptArgumentsHint({
  name,
  hint,
  placement,
}: {
  name: string;
  hint: string;
  placement: PromptMenuPlacement;
}) {
  return (
    <div
      aria-live="polite"
      className={cn(
        "pointer-events-none flex items-center gap-2 rounded-lg border border-border/60 bg-popover px-2.5 py-1 text-xs text-muted-foreground",
        PLACEMENT[placement]
      )}
    >
      <span className="shrink-0 font-mono text-foreground/85">/{name}</span>
      <span className="min-w-0 truncate font-mono text-meta">{hint}</span>
    </div>
  );
}
