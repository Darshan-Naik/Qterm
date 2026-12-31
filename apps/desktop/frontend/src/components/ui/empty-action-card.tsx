import { cn } from "@/lib/utils";
import type { EmptyAction } from "./empty-state";
import { Kbd } from "./kbd";

/** One of the things to do on an empty page, with room to say what it is. */
export function EmptyActionCard({ action: { label, description, icon: Icon, hotkey, onClick, primary } }: { action: EmptyAction }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "group flex items-start gap-3 rounded-lg border bg-card/60 px-3 py-2.5 text-left transition-colors focus-ring hover:bg-card",
        primary ? "border-primary/40 bg-primary/5 hover:border-primary/70" : "border-border/60 hover:border-border"
      )}
    >
      {Icon ? (
        <span
          className={cn(
            "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md border bg-background transition-colors",
            primary ? "border-primary/40 text-primary" : "border-border/60 text-muted-foreground group-hover:text-foreground"
          )}
        >
          <Icon className="size-3.5" />
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-sm font-medium text-foreground">{label}</span>
          <Kbd>{hotkey}</Kbd>
        </span>
        {description ? (
          <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{description}</span>
        ) : null}
      </span>
    </button>
  );
}
