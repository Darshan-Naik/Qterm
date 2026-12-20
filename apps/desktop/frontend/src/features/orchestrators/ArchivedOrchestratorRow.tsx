import { Network, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DeleteOrchestrator, SetOrchestratorArchived } from "../../../wailsjs/go/main/App";
import { WithTooltip } from "@/components/ui/tooltip";
import { confirm } from "@/lib/confirm";
import { refreshOrchestrators, type OrchestratorItem } from "./useOrchestrators";

const fail = (fallback: string) => (e: unknown) =>
  toast.error(String((e as { message?: string })?.message || e || fallback));

/** One archived orchestrator in the sidebar archive: restore or delete on hover. */
export function ArchivedOrchestratorRow({ orchestrator }: { orchestrator: OrchestratorItem }) {
  const onDelete = async () => {
    const ok = await confirm({
      title: `Delete orchestrator "${orchestrator.title}"?`,
      description: "The orchestrator and its member sessions will be removed.",
      confirmLabel: "Delete orchestrator",
      destructive: true,
    });
    if (!ok) return;
    void DeleteOrchestrator(orchestrator.id)
      .then(() => refreshOrchestrators())
      .catch(fail("Could not delete orchestrator"));
  };
  return (
    <div className="group/arch relative flex items-center gap-2 rounded-md px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground">
      <Network className="size-3 shrink-0 opacity-70" />
      <span className="min-w-0 flex-1 truncate" title={orchestrator.title}>
        {orchestrator.title}
      </span>
      <span className="shrink-0 text-[10px] text-muted-foreground/40 transition-opacity group-hover/arch:opacity-0 group-focus-within/arch:opacity-0">
        Orchestrator
      </span>
      <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-0.5 opacity-0 transition-opacity group-hover/arch:opacity-100 group-focus-within/arch:opacity-100">
        <WithTooltip label="Restore">
          <button
            type="button"
            className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground"
            aria-label="Restore orchestrator"
            onClick={() =>
              void SetOrchestratorArchived(orchestrator.id, false)
                .then(() => refreshOrchestrators())
                .catch(fail("Could not restore orchestrator"))
            }
          >
            <RotateCcw className="size-3" />
          </button>
        </WithTooltip>
        <WithTooltip label="Delete forever">
          <button
            type="button"
            className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-destructive"
            aria-label="Delete orchestrator forever"
            onClick={() => void onDelete()}
          >
            <Trash2 className="size-3" />
          </button>
        </WithTooltip>
      </div>
    </div>
  );
}
