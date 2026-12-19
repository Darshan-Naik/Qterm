import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { Runtime } from "./scripts";

/** The toolchain the project's scripts run under ("Java 8"), or that it's missing. */
export function RuntimeLabel({ runtime }: { runtime: Runtime }) {
  return (
    <WithTooltip label={runtime.missing ? `${runtime.label} is not installed` : runtime.detail}>
      <span
        className={cn(
          "truncate text-[10px] font-medium",
          runtime.missing ? "text-[var(--color-status-waiting)]" : "text-muted-foreground"
        )}
      >
        {runtime.missing ? `${runtime.label} missing` : runtime.label}
      </span>
    </WithTooltip>
  );
}
