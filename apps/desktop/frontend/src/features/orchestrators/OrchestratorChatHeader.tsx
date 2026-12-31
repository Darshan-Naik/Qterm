import { ArrowUpRight } from "lucide-react";
import { STATUS_COLOR } from "./memberStatus";
import { OrchestratorPaneGrip } from "./OrchestratorPaneGrip";
import type { Team } from "./team";
import type { TeamCanvasMember } from "./TeamNode";
import { useMemberStatus } from "./useMemberStatus";

type OrchestratorChatHeaderProps = {
  member: TeamCanvasMember;
  team: Team<TeamCanvasMember>;
  agent: string;
  onOpenInTab: () => void;
};

/** Whose chat is on show and what they are doing. Apart from the chat, so a new status doesn't draw that again. */
export function OrchestratorChatHeader({ member, team, agent, onOpenInTab }: OrchestratorChatHeaderProps) {
  const { tone, label } = useMemberStatus(team, member);
  return (
    <div className="flex h-8 shrink-0 items-center gap-2 border-b border-border/60 px-3 text-xs">
      <OrchestratorPaneGrip pane="chat" />
      <span className="size-1.5 shrink-0 rounded-full" style={{ background: STATUS_COLOR[tone] }} />
      <span className="truncate font-medium text-foreground">{member.name || member.role}</span>
      {agent ? <span className="shrink-0 text-muted-foreground">{agent}</span> : null}
      <span className="min-w-0 truncate text-muted-foreground/75">{label}</span>
      <div className="flex-1" />
      <button
        type="button"
        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-meta text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-ring"
        onClick={onOpenInTab}
      >
        Open in tab
        <ArrowUpRight className="size-3" />
      </button>
    </div>
  );
}
