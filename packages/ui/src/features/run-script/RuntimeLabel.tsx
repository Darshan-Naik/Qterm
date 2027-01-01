import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { Runtime } from "./scripts";

/** The toolchain the project's scripts run under ("Java 8"), or that it's missing. */
export function RuntimeLabel({ runtime }: { runtime: Runtime }) {
  return (
    <WithTooltip
      label={
        runtime.missing
          ? `Needs ${runtime.label}, which isn't installed. Using the shell's.`
          : `Runs under ${[runtime.label, runtime.detail].filter(Boolean).join(" · ")}`
      }
    >
      <span
        className={cn(
          "truncate text-micro font-medium",
          runtime.missing ? "text-status-waiting" : "text-muted-foreground"
        )}
      >
        {runtime.missing ? `${runtime.label} missing` : runtime.label}
      </span>
    </WithTooltip>
  );
}
