import { AlertTriangle, Check, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ProviderUpdate } from "./types";

const chip =
  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium";

/** Where one provider stands: checking, behind, current or unknown. */
export function ProviderStatusChip({ provider }: { provider: ProviderUpdate }) {
  if (provider.checking) {
    return (
      <span className={cn(chip, "bg-muted text-muted-foreground")}>
        <Loader2 className="size-2.5 animate-spin" />
        Checking
      </span>
    );
  }
  if (!provider.installed) {
    return (
      <span className={cn(chip, "bg-muted text-muted-foreground")}>
        Not installed
      </span>
    );
  }
  switch (provider.status) {
    case "required-update":
      return (
        <span
          className={cn(
            chip,
            "bg-amber-500/12 text-amber-600 dark:text-amber-400",
          )}
        >
          <AlertTriangle className="size-2.5" />
          Required
        </span>
      );
    case "update-available":
      return (
        <span className={cn(chip, "bg-primary/12 text-primary")}>
          Update available
        </span>
      );
    case "up-to-date":
      return (
        <span
          className={cn(
            chip,
            "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400",
          )}
        >
          <Check className="size-2.5" />
          Up to date
        </span>
      );
    default:
      return null;
  }
}
