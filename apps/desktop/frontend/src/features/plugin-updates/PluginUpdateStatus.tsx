import { AlertTriangle, ArrowUp, Check, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/utils";
import { updatablePlugins } from "./pluginUpdateModel";
import type { PluginUpdate } from "./types";

type PluginUpdateStatusProps = {
  /** null when the provider can't check; undefined before the first answer. */
  infos: PluginUpdate[] | null | undefined;
  checking: boolean;
  failed: boolean;
  updatingAll?: boolean;
  onRecheck: () => void;
  onUpdateAll?: () => void;
};

/** One line above the plugin list: checking, how many updates, or all current. */
export function PluginUpdateStatus({ infos, checking, failed, updatingAll, onRecheck, onUpdateAll }: PluginUpdateStatusProps) {
  if (infos === null || (!checking && !failed && infos === undefined)) return null;
  const count = updatablePlugins(infos).length;
  const hasUpdates = !checking && count > 0;
  const label = checking
    ? "Checking for plugin updates…"
    : failed
      ? "Couldn't check for updates"
      : count > 0
        ? `${count} ${count === 1 ? "update" : "updates"} available`
        : "All plugins up to date";
  const Icon = checking ? Loader2 : failed ? AlertTriangle : count > 0 ? ArrowUp : Check;

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex items-center gap-2 px-4 py-2 text-xs",
        hasUpdates ? "text-primary" : "text-muted-foreground"
      )}
    >
      <Icon className={cn("size-3.5 shrink-0", checking && "animate-spin")} />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {hasUpdates && onUpdateAll ? (
        <Button size="sm" variant="ghost" disabled={updatingAll} onClick={onUpdateAll}>
          {updatingAll ? <Loader2 className="animate-spin" /> : null}
          {updatingAll ? "Updating…" : "Update all"}
        </Button>
      ) : null}
      <IconButton label="Check again" disabled={checking || updatingAll} onClick={onRecheck}>
        <RefreshCw />
      </IconButton>
    </div>
  );
}
