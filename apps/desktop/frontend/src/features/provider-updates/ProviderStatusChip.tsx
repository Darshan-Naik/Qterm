import { AlertTriangle, Check, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ProviderUpdate } from "./types";

const chip =
  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-micro font-medium";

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
            "bg-status-waiting/12 text-status-waiting",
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
            "bg-status-success/12 text-status-success",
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
