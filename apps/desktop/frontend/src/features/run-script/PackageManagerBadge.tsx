import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** The project's package manager; a click cycles it and stores the choice. */
export function PackageManagerBadge({
  effective,
  detected,
  onCycle,
}: {
  effective: string;
  detected?: string;
  onCycle: () => void;
}) {
  const overridden = !!detected && detected !== effective;
  return (
    <WithTooltip label={overridden ? `Switch package manager (detected ${detected})` : "Switch package manager"}>
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onCycle();
        }}
        className={cn(
          "rounded border border-border/60 px-1.5 py-0.5 text-[10px] font-medium transition-colors hover:bg-accent hover:text-foreground",
          overridden ? "text-foreground" : "text-muted-foreground"
        )}
      >
        {effective}
      </button>
    </WithTooltip>
  );
}
