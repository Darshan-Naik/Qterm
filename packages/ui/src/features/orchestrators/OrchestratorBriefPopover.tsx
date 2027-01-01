import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { isSessionWorktree } from "@/features/git";
import { formatDateTime } from "@/lib/formatTime";
import { isUnbound } from "@/lib/sessions";
import { useGitStatus } from "@/queries";
import { useUI } from "@/store/ui";
import { adapterLabel, type AgentCLIOption } from "./adapterLabels";
import type { OrchestratorRoleOpt } from "./OrchestratorEditorDialog";
import type { OrchestratorItem } from "./useOrchestrators";

function Row({ label, value }: { label: string; value?: string }) {
  if (!value) return null;
  return (
    <div className="flex gap-3 text-xs">
      <span className="w-16 shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 break-words text-foreground/90">{value}</span>
    </div>
  );
}

/** The orchestrator's brief and the choices it was started with, read-only. */
export function OrchestratorBriefPopover({
  orchestrator,
  roles,
  clis,
  open,
  onOpenChange,
}: {
  orchestrator: OrchestratorItem;
  roles: OrchestratorRoleOpt[];
  clis: AgentCLIOption[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const project = useUI((s) => s.projects.find((p) => p.id === orchestrator.projectId));
  const folder = orchestrator.cwd || project?.path || "";
  const inWorktree = !!project && isSessionWorktree(folder, project.path);
  const { data: git } = useGitStatus(open && project ? folder : undefined);
  const roster = (orchestrator.roleIds || [])
    .map((id) => roles.find((r) => r.id === id)?.label || id)
    .join(", ");
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          title="Orchestrator brief"
          className="text-muted-foreground hover:text-foreground"
        >
          <FileText />
          <span className="@max-[720px]/orchestrator:hidden">Brief</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[26rem] space-y-3 overflow-y-auto overscroll-contain p-3">
        <p className="max-h-60 select-text overflow-y-auto whitespace-pre-wrap break-words text-sm leading-relaxed">
          {orchestrator.brief || "No brief."}
        </p>
        <div className="space-y-1.5 border-t border-border/60 pt-2.5">
          <Row
            label="Project"
            value={project ? `${project.name}${inWorktree ? " (worktree)" : ""}` : isUnbound(orchestrator.projectId || "") ? "Home" : undefined}
          />
          <Row label="Branch" value={(git as { branch?: string } | undefined)?.branch} />
          <Row label="Started" value={orchestrator.createdAt ? formatDateTime(orchestrator.createdAt) : undefined} />
          <Row label="Agent" value={orchestrator.adapterId ? adapterLabel(clis, orchestrator.adapterId) : undefined} />
          <Row label="Model" value={orchestrator.model} />
          <Row label="Effort" value={orchestrator.effort} />
          <Row label="Approval" value={orchestrator.approvalMode === "gated" ? "Gated" : "Autonomous"} />
          <Row label="Roster" value={roster || "Every enabled role"} />
          <Row label="Ended" value={orchestrator.endedReason} />
        </div>
      </PopoverContent>
    </Popover>
  );
}
