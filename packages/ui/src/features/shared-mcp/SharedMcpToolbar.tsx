import { Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SettingsToolbar } from "@/features/settings/ui/SettingsToolbar";
import { cn } from "@/lib/utils";

type SharedMcpToolbarProps = {
  refreshing: boolean;
  onRefresh: () => void;
  /** Left out while the empty page offers it. */
  onAdd?: () => void;
};

/** The top of the page: what changing anything here does, and its actions. */
export function SharedMcpToolbar({ refreshing, onRefresh, onAdd }: SharedMcpToolbarProps) {
  return (
    <SettingsToolbar>
      <p className="min-w-48 flex-1 text-xs text-muted-foreground">Changes apply to new sessions.</p>
      <Button variant="outline" disabled={refreshing} onClick={onRefresh}>
        <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />
        Refresh
      </Button>
      {onAdd ? (
        <Button onClick={onAdd}>
          <Plus />
          Add server
        </Button>
      ) : null}
    </SettingsToolbar>
  );
}
