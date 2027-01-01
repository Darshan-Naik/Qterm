import { Network, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DeleteOrchestrator, SetOrchestratorArchived } from "../../../wailsjs/go/main/App";
import { IconButton } from "@/components/ui/icon-button";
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
    <div className="group/arch relative flex items-center gap-2 rounded-md px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-hover hover:pr-14 hover:text-foreground">
      <Network className="size-3.5 shrink-0 opacity-70" />
      <span className="min-w-0 flex-1 truncate" title={orchestrator.title}>
        {orchestrator.title}
      </span>
      <span className="shrink-0 text-micro text-muted-foreground/70 group-hover/arch:hidden pointer-coarse:hidden">
        Orchestrator
      </span>
      <div className="pointer-events-none absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-0.5 opacity-0 transition-opacity group-hover/arch:pointer-events-auto group-hover/arch:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100">
        <IconButton
          label="Restore"
          size="sm"
          onClick={() =>
            void SetOrchestratorArchived(orchestrator.id, false)
              .then(() => refreshOrchestrators())
              .catch(fail("Could not restore orchestrator"))
          }
        >
          <RotateCcw />
        </IconButton>
        <IconButton
          label="Delete forever"
          size="sm"
          tone="danger"
          onClick={() => void onDelete()}
        >
          <Trash2 />
        </IconButton>
      </div>
    </div>
  );
}
