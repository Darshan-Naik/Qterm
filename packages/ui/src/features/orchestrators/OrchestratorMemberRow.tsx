import { SetOrchestratorMemberState } from "../../../wailsjs/go/main/App";
import { toast } from "sonner";
import { AgentMark } from "@/features/sidebar/AgentMark";
import { rowLook } from "@/features/sidebar/rowLook";
import { openRowMenu, useRowMenuOpen } from "@/features/sidebar/rowMenu";
import { SessionNestingGuides } from "@/features/sidebar/SessionNestingGuides";
import { INDENT_PX } from "@/features/sidebar/treeGeometry";
import { errorMessage } from "@/lib/errorMessage";
import { NAV_ROW_FOCUS } from "@/lib/navRows";
import { focusSession } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { adapterLabel, type AgentCLIOption } from "./adapterLabels";
import type { OrchestratorRoleOpt } from "./OrchestratorEditorDialog";
import type { Team } from "./team";
import { useMemberStatus } from "./useMemberStatus";
import { refreshOrchestrators, type OrchestratorMember } from "./useOrchestrators";

type OrchestratorMemberRowProps = {
  orchestratorId: string;
  member: OrchestratorMember;
  team: Team<OrchestratorMember>;
  depth: number;
  trail: readonly boolean[];
  accent?: string;
  roles: OrchestratorRoleOpt[];
  clis: AgentCLIOption[];
  /** A bot has the team to itself. */
  kept?: boolean;
};

function seatOf(member: OrchestratorMember, roles: OrchestratorRoleOpt[]): string {
  if (member.role === "lead") return "Lead";
  const role = roles.find((r) => r.id === member.roleId || r.name === member.role);
  if (role?.label) return role.label;
  if (!member.role || member.role === "member") return "Member";
  return member.role.charAt(0).toUpperCase() + member.role.slice(1);
}

/** One member under its orchestrator's row: a session's row, with its seat on the team at the end. */
export function OrchestratorMemberRow({
  orchestratorId,
  member,
  team,
  depth,
  trail,
  accent,
  roles,
  clis,
  kept,
}: OrchestratorMemberRowProps) {
  const id = member.sessionId;
  const focused = useUI((s) => s.focusedSessionId === id);
  // The menu is about its session, and that one goes with the member.
  const hasSession = useUI((s) => s.sessions.some((x) => x.id === id));
  const menuOpen = useRowMenuOpen("session", id);
  const status = useMemberStatus(team, member);
  const seat = seatOf(member, roles);
  const name = member.name || seat;
  const agent = member.adapterId ? adapterLabel(clis, member.adapterId) : "";
  const look = status.tone === "waiting" || status.tone === "failed" || status.tone === "done" ? status.tone : null;

  const dismiss = async () => {
    try {
      await SetOrchestratorMemberState(orchestratorId, id, "dismissed");
      await refreshOrchestrators();
    } catch (e) {
      toast.error(errorMessage(e, "Could not dismiss member"));
    }
  };

  return (
    <div
      data-session-row={id}
      className={cn(
        "group/row relative flex min-h-8 w-full min-w-0 items-center rounded-md",
        rowLook({ active: focused, menuOpen, status: look })
      )}
      style={{ paddingLeft: depth * INDENT_PX }}
      onContextMenu={hasSession ? (e) => openRowMenu(e, "session", id) : undefined}
    >
      <SessionNestingGuides depth={depth} trail={trail} hasDisclosure={false} />
      <button
        type="button"
        data-nav-row=""
        title={[name, name === seat ? "" : seat, agent, status.label].filter(Boolean).join(" · ")}
        className={cn("flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-3 py-1 text-left", NAV_ROW_FOCUS)}
        onClick={() => void focusSession(id)}
      >
        <span className="flex size-3 shrink-0 items-center justify-center">
          <AgentMark
            agent={member.adapterId}
            state={status.anim}
            failed={status.tone === "failed"}
            iconClassName="size-3"
            orbSize={16}
            orbColor={accent}
            label={status.label}
          />
        </span>
        <span className="min-w-0 flex-1 truncate">{name}</span>
        {name === seat ? null : (
          <span className="max-w-[42%] shrink truncate text-meta font-normal text-muted-foreground/70 transition-opacity group-hover/row:group-has-[[data-dismiss]]/row:opacity-0 group-has-[[data-dismiss]:focus-visible]/row:opacity-0 pointer-coarse:group-has-">
            {seat}
          </span>
        )}
      </button>
      {!kept && member.role !== "lead" && member.state !== "dismissed" ? (
        <button
          type="button"
          data-dismiss=""
          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded px-1.5 py-0.5 text-micro text-muted-foreground opacity-0 transition-opacity focus-ring hover:text-foreground focus-visible:opacity-100 group-hover/row:opacity-100 pointer-coarse:opacity-100"
          onClick={() => void dismiss()}
        >
          Dismiss
        </button>
      ) : null}
    </div>
  );
}
