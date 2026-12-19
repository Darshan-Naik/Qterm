import { AlertTriangle, ArrowUp, Check, Loader2, RefreshCw } from "lucide-react";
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
        "flex items-center gap-2 px-4 py-2 text-[11.5px]",
        hasUpdates ? "text-primary" : "text-muted-foreground"
      )}
    >
      <Icon className={cn("size-3.5 shrink-0", checking && "animate-spin")} />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {hasUpdates && onUpdateAll ? (
        <button
          type="button"
          onClick={onUpdateAll}
          disabled={updatingAll}
          className="inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 font-medium hover:bg-primary/10 disabled:opacity-60"
        >
          {updatingAll ? <Loader2 className="size-3 animate-spin" /> : null}
          {updatingAll ? "Updating…" : "Update all"}
        </button>
      ) : null}
      <button
        type="button"
        onClick={onRecheck}
        disabled={checking || updatingAll}
        title="Check again"
        aria-label="Check for plugin updates again"
        className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-40"
      >
        <RefreshCw className="size-3" />
      </button>
    </div>
  );
}
