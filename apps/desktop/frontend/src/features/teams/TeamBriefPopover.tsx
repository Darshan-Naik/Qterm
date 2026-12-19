import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { adapterLabel, type AgentCLIOption } from "./adapterLabels";
import type { TeamRoleOpt } from "./TeamEditorDialog";
import type { TeamItem } from "./useTeams";

function Row({ label, value }: { label: string; value?: string }) {
  if (!value) return null;
  return (
    <div className="flex gap-3 text-[12px]">
      <span className="w-16 shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 break-words text-foreground/90">{value}</span>
    </div>
  );
}

/** The team's brief and the choices it was started with, read-only. */
export function TeamBriefPopover({
  team,
  roles,
  clis,
}: {
  team: TeamItem;
  roles: TeamRoleOpt[];
  clis: AgentCLIOption[];
}) {
  const roster = (team.roleIds || [])
    .map((id) => roles.find((r) => r.id === id)?.label || id)
    .join(", ");
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-7 gap-1.5 px-2 text-[11.5px] text-muted-foreground hover:text-foreground"
        >
          <FileText className="size-3.5" />
          Brief
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[26rem] space-y-3 p-3">
        <p className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words text-[12.5px] leading-relaxed">
          {team.brief || "No brief."}
        </p>
        <div className="space-y-1.5 border-t border-border/60 pt-2.5">
          <Row label="Agent" value={team.adapterId ? adapterLabel(clis, team.adapterId) : undefined} />
          <Row label="Model" value={team.model} />
          <Row label="Effort" value={team.effort} />
          <Row label="Approval" value={team.approvalMode === "gated" ? "Gated" : "Autonomous"} />
          <Row label="Roster" value={roster || "Every enabled role"} />
          <Row label="Ended" value={team.endedReason} />
        </div>
      </PopoverContent>
    </Popover>
  );
}
